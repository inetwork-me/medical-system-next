"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  getTreasuryCustodyReceipt,
  giveTreasuryCustody,
  listTreasuryPeople,
  settleTreasuryCustody,
  type ApiTreasuryCustody,
  type ApiTreasuryCustodyPerson,
  type ApiTreasuryCustodyRest,
  type ApiTreasuryKind,
  type ApiTreasuryPerson,
  type ApiTreasuryRow,
} from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FilePick } from "./file-pick"
import { halalasOf, riyadhToday, useLiveText, useSaveKey } from "./live-parts"
import { CodeLine, KvRows, Note } from "./parts"

const WIDTH = "sm:max-w-140"
/** The server takes this many receipts in one settlement. */
const MAX_RECEIPTS = 10

const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10)

/** The words of a refusal, or null when it is not one of ours (the save failed). */
function useRefusal() {
  const t = useTranslations("treasuryCash.custody.live")
  const td = useTranslations("treasuryCash.dialog")
  const { sar, named } = useLiveText()
  return (e: unknown, treasury: string): string | null => {
    if (!(e instanceof ApiError)) return null
    switch (e.code) {
      case "no_open_shift":
        return td("noShift", { treasury })
      case "not_enough_cash":
        return e.cash ? td("notEnough", { treasury: named(e.cash), amount: sar(e.cash.available) }) : null
      case "unknown_treasury":
        return t("unknownTreasury")
      case "unknown_person":
        return t("unknownPerson")
      default:
        return null
    }
  }
}

/* ================================================================== Give custody */

/** The people of the branch for the Person field: the first ones at once, then the server's answer to what is typed (after 200 ms). */
function usePeople(term: string) {
  const [found, setFound] = React.useState<ApiTreasuryCustodyPerson[]>([])
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading")
  React.useEffect(() => {
    const ctl = new AbortController()
    const timer = window.setTimeout(
      () =>
        listTreasuryPeople(term, ctl.signal).then(
          (res) => {
            if (ctl.signal.aborted) return
            setFound(res.data)
            setState("ready")
          },
          () => {
            if (ctl.signal.aborted) return
            setFound([])
            setState("error")
          }
        ),
      term ? 200 : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.abort()
    }
  }, [term])
  return { found, state }
}

/** Give custody on the real API: the cash leaves the treasury's open shift at once. A refused or failed save keeps the dialog and what was typed. */
export function GiveCustodyLive({
  treasuries,
  treasury: wanted,
  onOpenChange,
  onSaved,
}: {
  treasuries: ApiTreasuryRow[]
  treasury: number | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useTranslations("treasuryCash.dialog.give")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const tv = useTranslations("treasuryCash.custody.live")
  const ta = useTranslations("treasury.actions")
  const { ar, sar, named, who, weekday } = useLiveText()
  const refusal = useRefusal()
  const saveKey = useSaveKey()
  const askId = React.useId()
  const [amount, setAmount] = React.useState("")
  const [person, setPerson] = React.useState<ApiTreasuryCustodyPerson | null>(null)
  const [search, setSearch] = React.useState("")
  const [purpose, setPurpose] = React.useState("")
  const [due, setDue] = React.useState("")
  const [treasury, setTreasury] = React.useState(() => String((treasuries.find((x) => x.id === wanted) ?? treasuries.find((x) => x.kind === "main") ?? treasuries[0])?.id ?? ""))
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const { found, state } = usePeople(search.trim())

  const today = riyadhToday()
  const place = treasuries.find((x) => String(x.id) === treasury)
  const typed = halalasOf(amount)
  const halalas = typed !== null && typed > 0 ? typed : null
  const errs = {
    amount: halalas === null ? t("errAmount") : undefined,
    person: !person ? tv("errPerson") : undefined,
    purpose: !purpose.trim() ? t("errPurpose") : undefined,
    due: due <= today ? t("errDate") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  // The picked person stays in the list while another name is typed, so the field keeps showing them.
  const people = person && !found.some((x) => x.id === person.id) ? [...found, person] : found
  const option = (x: ApiTreasuryCustodyPerson) => (x.role ? t("personOpt", { name: who(x), role: named(x.role) }) : who(x))

  const save = () => {
    setTried(true)
    if (saving || halalas === null || !place || !person || invalid) return
    setRefused(null)
    setSaving(true)
    const fields = { user_id: person.id, amount: halalas, purpose: purpose.trim(), due_on: due, treasury_id: place.id }
    giveTreasuryCustody({ ...fields, save_key: saveKey(JSON.stringify(fields)) }).then(
      ({ data: c }) => {
        toast.success(tt("custodyGiven", { id: c.no }), { description: tt("givenText", { name: who(c.person), amount: sar(c.given), day: weekday(c.due_on) }) })
        onOpenChange(false)
        onSaved()
      },
      (e: unknown) => {
        setSaving(false)
        const known = e instanceof ApiError && e.code === "own_custody" ? tv("ownGive") : refusal(e, named(place))
        if (known) return setRefused(known)
        toast.error(tv("giveFailed"), { description: tv("failedText"), retry: save })
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="user-tick"
      title={t("title")}
      description={place ? named(place) : undefined}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} loading={saving}>
          {t("give")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
        <Field label={t("person")} required error={tried ? errs.person : undefined}>
          {(c) => (
            <Combobox
              {...c}
              options={people.map((x) => ({ value: String(x.id), label: option(x) }))}
              value={person ? String(person.id) : ""}
              onChange={(v) => {
                setPerson(people.find((x) => String(x.id) === v) ?? null)
                setSearch("")
                setRefused(null)
              }}
              onSearch={setSearch}
              placeholder={tv("pickPerson")}
              searchPlaceholder={tv("searchPerson")}
              emptyText={state === "ready" ? tv("noPerson") : state === "error" ? tv("peopleFailed") : "…"}
              className="w-full"
            />
          )}
        </Field>
      </div>
      <Field label={t("purpose")} required error={tried ? errs.purpose : undefined}>
        <Input value={purpose} maxLength={200} onChange={(e) => setPurpose(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("settleBy")} required error={tried ? errs.due : undefined}>
          {(c) => <DatePicker {...c} value={toDate(due)} onChange={(d) => setDue(fromDate(d))} min={toDate(addDays(today, 1))} placeholder={weekday(addDays(today, 1))} className="w-full" />}
        </Field>
        <Field label={t("from")} required>
          {(c) => (
            <Select
              value={treasury}
              onValueChange={(v) => {
                setTreasury(v)
                setRefused(null)
              }}
            >
              <SelectTrigger {...c} className="w-full">
                <SelectValue>{place ? named(place) : "—"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {treasuries.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {named(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Unavailable reason="notAvailable" align="start">
        <span className="flex items-center gap-2">
          <Checkbox id={askId} checked={false} disabled />
          <Label htmlFor={askId} className="text-sm font-normal">
            {t("askReceipts")}
          </Label>
        </span>
      </Unavailable>
      {tried && invalid ? <Note tone="destructive">{td("newVoucher.fix")}</Note> : refused ? <Note tone="destructive">{refused}</Note> : null}
    </ResponsiveDialog>
  )
}

/* ================================================================== Settle custody */

/** The receipts a custody was settled with so far. Each one is fetched when it is pressed; the tab is opened first so the browser does not block it. */
function SavedReceipts({ c }: { c: ApiTreasuryCustody }) {
  const tv = useTranslations("treasuryCash.custody.live")
  const open = async (id: number) => {
    const tab = window.open("", "_blank")
    try {
      const url = URL.createObjectURL(await getTreasuryCustodyReceipt(c.id, id))
      if (tab) tab.location.href = url
      else window.open(url, "_blank")
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      tab?.close()
      toast.error(tv("receiptFailed"), { description: tv("failedText"), retry: () => void open(id) })
    }
  }
  if (!c.receipts.length) return null
  return (
    <ul className="flex flex-wrap gap-2">
      {c.receipts.map((r) => (
        <li key={r.id} className="max-w-full">
          <Button variant="outline" size="sm" className="max-w-full" onClick={() => void open(r.id)} aria-label={tv("openReceipt", { name: r.name })}>
            <Icon name="attach-circle" size={16} />
            <bdi className="truncate">{r.name}</bdi>
          </Button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Settle custody for a person who may settle it: what was spent, its receipts, and what happens to the cash that is left. Everybody else, and a settled
 * custody, gets the same dialog to read.
 */
export function CustodyLive({ row: c, onOpenChange, onSettled }: { row: ApiTreasuryCustody; onOpenChange: (open: boolean) => void; onSettled: () => void }) {
  const t = useTranslations("treasuryCash.dialog.settle")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const tv = useTranslations("treasuryCash.custody.live")
  const ta = useTranslations("treasury.actions")
  const { ar, sar, named, who, firstOf, weekday, date } = useLiveText()
  const refusal = useRefusal()
  const saveKey = useSaveKey()
  const [spentText, setSpent] = React.useState("")
  const [files, setFiles] = React.useState<File[]>([])
  const [rest, setRest] = React.useState<ApiTreasuryCustodyRest>("returned")
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)

  const settling = c.can_settle
  const typed = halalasOf(spentText)
  const over = typed !== null && typed > c.given
  const spent = settling ? (typed !== null && !over ? typed : 0) : c.spent
  const left = settling ? c.given - spent : c.left
  const errs = {
    // Too much shows at once; an empty field only after Settle.
    spent: over ? tv("spentOver", { amount: sar(c.given) }) : tried && typed === null ? tv("errSpent") : undefined,
    receipts: tried && spent > 0 && files.length === 0 ? tv("errReceipts") : undefined,
  }
  /** "back in the main treasury" / "رجع للخزينة الرئيسية" (the Arabic "to" joins the name). */
  const backTo = (x: ApiTreasuryPerson & { kind: ApiTreasuryKind }) => {
    const name = x.kind === "main" ? tt("mainTreasury") : named(x)
    return !ar ? name : name.startsWith("ال") ? `لل${name.slice(2)}` : `ل${name}`
  }

  const settle = () => {
    setTried(true)
    if (saving || typed === null || over || (typed > 0 && files.length === 0)) return
    setRefused(null)
    setSaving(true)
    const fields = { spent: typed, rest: left > 0 ? rest : null, note: note.trim() || null, rounds: c.rounds }
    const key = saveKey(JSON.stringify([fields, files.map((f) => [f.name, f.size, f.lastModified])]))
    settleTreasuryCustody(c.id, { ...fields, save_key: key }, files).then(
      ({ data, settlement: s }) => {
        const description = s.kept
          ? tt("keepText", { amount: sar(s.kept), name: firstOf(c.person), day: weekday(data.due_on) })
          : s.returned
            ? tt("backIn", { amount: sar(s.returned), treasury: backTo(c.treasury) })
            : tt("nothingLeft")
        toast.success(tt("custodySettled"), { description })
        onOpenChange(false)
        onSettled()
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : null
        // Nothing is left to send from this dialog: the list shows the custody as it is now.
        if (code === "already_settled" || code === "custody_changed" || code === "own_custody") {
          toast.warning(tv(code === "already_settled" ? "alreadySettled" : code === "custody_changed" ? "changed" : "own"))
          onOpenChange(false)
          return onSettled()
        }
        const known = refusal(e, named(c.treasury))
        if (known) return setRefused(known)
        toast.error(tv("settleFailed"), { description: tv("failedText"), retry: settle })
      }
    )
  }

  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [t("given", { g: "other" }), sar(c.given)],
    [t("receipts"), t("receiptsVal", { amount: sar(spent), n: settling ? files.length : c.receipts.length })],
    [t("left"), sar(left), left > 0 && c.status !== "settled" ? "warning" : undefined],
  ]
  if (!settling) {
    rows.unshift([t("purpose"), <bdi key="p">{c.purpose}</bdi>])
    rows.push(c.settled_on ? [t("settled"), date(c.settled_on), "success"] : [t("settleBy"), weekday(c.due_on)])
  }
  const leftQ = t("leftQ", { amount: sar(left) })

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="security-user"
      title={settling ? t("title") : t("viewTitle")}
      description={
        <CodeLine code={c.no}>
          <bdi>{who(c.person)}</bdi>
        </CodeLine>
      }
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {settling ? ta("cancel") : td("close")}
        </Button>
      }
      primary={
        settling ? (
          <Button onClick={settle} loading={saving}>
            {t("settle")}
          </Button>
        ) : undefined
      }
    >
      <KvRows boxed rows={rows} />
      <SavedReceipts c={c} />
      {settling && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tv("spent")} required error={errs.spent}>
              <Input inputMode="decimal" value={spentText} onChange={(e) => setSpent(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
            </Field>
            {files.length < MAX_RECEIPTS && <FilePick label={t("receipts")} empty={td("newVoucher.attach")} value={null} onChange={(f) => setFiles((l) => [...l, f])} error={errs.receipts} />}
          </div>
          {files.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {files.map((f, i) => (
                <li key={i} className="flex items-center gap-2 text-sm text-foreground">
                  <Icon name="attach-circle" size={16} className="shrink-0 text-muted-foreground" />
                  <bdi className="min-w-0 flex-1 truncate">{f.name}</bdi>
                  <Button variant="ghost" size="icon-sm" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={tv("remove", { name: f.name })}>
                    <Icon name="close-circle" size={18} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {left > 0 && typed !== null && !over && (
            <Field label={leftQ} required>
              {() => (
                <Segmented
                  aria-label={leftQ}
                  value={rest}
                  onValueChange={(v) => {
                    setRest(v)
                    setRefused(null)
                  }}
                  options={[
                    { value: "returned", label: t("returned") },
                    { value: "keep", label: t("keep") },
                  ]}
                  className="w-full *:flex-1"
                />
              )}
            </Field>
          )}
          <Field label={td("yourNote")}>
            <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={td("optional")} />
          </Field>
        </>
      )}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}
