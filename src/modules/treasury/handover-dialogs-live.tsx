"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { acceptTreasuryShift, ApiError, handOverTreasuryShift, returnTreasuryShift, type ApiTreasuryHandover, type ApiTreasuryOutcome } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { halalasOf, placeOf, riyals, useLiveText } from "./live-parts"
import { Note, num } from "./parts"

/** `onDone` gets the shift after the write; `onStale` reads it again when somebody else changed it meanwhile. */
type Props = { shift: ApiTreasuryHandover; onOpenChange: (open: boolean) => void; onDone: (next: ApiTreasuryHandover) => void; onStale: () => void }
const W = "sm:max-w-140"
/** The notes a drawer is counted in, in halalas (D297); the last line takes an amount. */
const NOTES = [50_000, 20_000, 10_000, 5_000, 2_000, 1_000, 500]

/** Read-only value in a muted box. */
function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm break-words whitespace-pre-line text-foreground">{children}</span>
    </div>
  )
}

const amountOf = (halalas: number) => num(riyals(Math.abs(halalas)), halalas % 100 ? 2 : 0)

/** What every dialog does with a refusal that means the page is out of date, and with a failed save. */
function useRefused({ onOpenChange, onStale }: Pick<Props, "onOpenChange" | "onStale">, latest: React.RefObject<(() => void) | null>) {
  const th = useTranslations("treasury.handoverLive")
  // Try again in the message sends what is in the dialog now, and nothing once the dialog is closed.
  const retry = () => latest.current?.()
  return (e: unknown) => {
    const code = e instanceof ApiError ? e.code : null
    const stale =
      code === "not_open" ? th("notOpen") : code === "already_decided" ? th("alreadyDecided") : code === "count_changed" ? th("countChanged") : e instanceof ApiError && e.status === 403 ? th("notAllowed") : null
    if (stale === null) return void toast.error(th("failed"), { description: th("failedText"), retry })
    toast.warning(stale, { description: th("nowShown") })
    onOpenChange(false)
    onStale()
  }
}

/* ------------------------------------------------------------------ Count and hand over */

/**
 * Count and hand over: the drawer counted note by note (the server works out the total again), the short / over strip and the note a difference over the
 * branch's limit needs. When a payment comes in meanwhile, the new expected cash shows and the typed counts stay.
 */
export function HandOverLive({ shift: s, onOpenChange, onDone, onStale }: Props) {
  const t = useTranslations("treasury.dlg.hand")
  const th = useTranslations("treasury.handover")
  const tl = useTranslations("treasury.handoverLive")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const tc = useTranslations("common.availability")
  const { sar, who, firstOf, place } = useLiveText()
  const [counts, setCounts] = React.useState<Record<number, string>>({})
  const [coins, setCoins] = React.useState("")
  const [note, setNote] = React.useState("")
  const [expected, setExpected] = React.useState(s.expected)
  const [changed, setChanged] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const latest = React.useRef<(() => void) | null>(null)
  const refused = useRefused({ onOpenChange, onStale }, latest)

  const typed = NOTES.filter((n) => counts[n])
  const loose = coins.trim() === "" ? null : halalasOf(coins)
  const any = typed.length > 0 || loose !== null
  const counted = typed.reduce((sum, n) => sum + n * Number(counts[n]), loose ?? 0)
  const diff = counted - expected
  const needsNote = any && s.note_over !== null && Math.abs(diff) > s.note_over
  const errCount = any ? undefined : t("errCount")
  const errNote = needsNote && !note.trim() ? t("errNote") : undefined

  const save = () => {
    setTried(true)
    if (errCount || errNote || saving) return
    setSaving(true)
    handOverTreasuryShift(s.no, { notes: Object.fromEntries(typed.map((n) => [n, Number(counts[n])])), coins: loose, note: note.trim() || null, expected }).then(
      (res) => {
        toast.success(tt("handed"), res.data.reviewer ? { description: tt("handedSub", { name: firstOf(res.data.reviewer) }) } : undefined)
        onDone(res.data)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.code === "expected_changed" && e.expected !== undefined) {
          setExpected(e.expected)
          setChanged(true)
          return onStale()
        }
        // The branch's note limit changed while the page was open.
        if (e instanceof ApiError && e.code === "note_required") return onStale()
        refused(e)
      }
    )
  }

  React.useEffect(() => {
    latest.current = save
    return () => {
      latest.current = null
    }
  })

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={`${place(placeOf(s))} · ${who(s.cashier)}`}
      icon="empty-wallet-time"
      width={W}
      primary={
        <Button data-flow="tr-hd-save" onClick={save} loading={saving}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <div data-flow="tr-hd-expected" className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("expected")}>
          <bdi>{sar(expected)}</bdi>
        </Shown>
        <div className="flex flex-col gap-1.5">
          <Shown label={t("cards")}>
            <bdi>{sar(s.cards.amount)}</bdi>
          </Shown>
          <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
        </div>
      </div>
      {changed && (
        <Note tone="warning" icon="warning-2">
          {tl("expectedChanged", { amount: sar(expected) })}
        </Note>
      )}
      <Field label={t("byNote")} required error={tried ? errCount : undefined}>
        {() => (
          <div data-flow="tr-hd-notes" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {NOTES.map((n) => (
              <label key={n} className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  <bdi>{sar(n)}</bdi>
                  <span className="sr-only"> {th("notes")}</span>
                </span>
                <Input inputMode="numeric" value={counts[n] ?? ""} onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value.replace(/[^\d]/g, "").slice(0, 5) }))} className="h-7 w-14 px-2 text-center" aria-label={sar(n)} />
              </label>
            ))}
            <label className="flex items-center gap-2 rounded-md border px-2.5 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                <bdi>{th("coinsLabel")}</bdi>
                <span className="sr-only"> {th("coins")}</span>
              </span>
              <Input
                inputMode="decimal"
                value={coins}
                onChange={(e) => {
                  const v = e.target.value
                  if (/^\d{0,6}(\.\d{0,2})?$/.test(v)) setCoins(v)
                }}
                onBlur={() => setCoins((v) => v.replace(/^\./, "0.").replace(/\.$/, ""))}
                className="h-7 w-14 px-2 text-center"
                aria-label={th("coinsLabel")}
              />
            </label>
          </div>
        )}
      </Field>
      <div data-flow="tr-hd-counted">
        <Shown label={t("counted")}>
          <bdi className={cn(!any && "text-muted-foreground")}>{any ? sar(counted) : "—"}</bdi>
        </Shown>
      </div>
      {any && diff !== 0 && (
        <Note tone={needsNote ? "warning" : "info"} icon="warning-2">
          {s.note_over === null ? tl(diff < 0 ? "shortOnly" : "overOnly", { amount: amountOf(diff) }) : t(diff < 0 ? "short" : "over", { amount: amountOf(diff), n: num(riyals(s.note_over)) })}
        </Note>
      )}
      <Field label={t("note")} required={needsNote} error={tried ? errNote : undefined}>
        <Textarea data-flow="tr-hd-note" rows={2} maxLength={500} placeholder={t("notePh")} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {tried && (errCount || errNote) && <Note tone="destructive">{errCount ?? errNote}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Accept handover */

/**
 * Accept handover: counted, difference, the cashier's note, what happens to a difference and an optional note. Write off shows only within the person's
 * limit; an overage is never charged to the cashier.
 */
export function AcceptLive({ shift: s, onOpenChange, onDone, onStale }: Props) {
  const t = useTranslations("treasury.dlg.accept")
  const tl = useTranslations("treasury.handoverLive")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { sar, signed, firstOf, place } = useLiveText()
  const [decision, setDecision] = React.useState<ApiTreasuryOutcome | null>(null)
  const [note, setNote] = React.useState("")
  const [problem, setProblem] = React.useState<string | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const latest = React.useRef<(() => void) | null>(null)
  const refused = useRefused({ onOpenChange, onStale }, latest)
  const counted = s.counted ?? 0
  const diff = s.difference ?? 0
  const difference = signed(riyals(diff))
  const errDecision = diff !== 0 && !decision ? t("errDecision") : undefined
  const options: { id: ApiTreasuryOutcome; label: string }[] = [
    ...(diff < 0 ? [{ id: "charge" as const, label: t("charge") }] : []),
    ...(s.can.write_off ? [{ id: "write_off" as const, label: t("writeOff") }] : []),
    { id: "look_into", label: t("lookInto") },
  ]

  const save = () => {
    setTried(true)
    if (errDecision || saving) return
    setProblem(null)
    setSaving(true)
    acceptTreasuryShift(s.no, { counted, outcome: diff === 0 ? null : decision, note: note.trim() || null }).then(
      (res) => {
        // The main treasury keeps its own cash, so nothing moved.
        toast.success(tt("accepted"), s.treasury.kind === "main" ? undefined : { description: tt("acceptedSub", { amount: sar(counted) }) })
        onDone(res.data)
      },
      (e: unknown) => {
        setSaving(false)
        const code = e instanceof ApiError ? e.code : null
        if (code === "main_closed") return setProblem(tl("mainClosed"))
        if (code === "over_limit") {
          setDecision(null)
          setTried(false)
          setProblem(tl("overLimit"))
          return onStale()
        }
        refused(e)
      }
    )
  }

  React.useEffect(() => {
    latest.current = save
    return () => {
      latest.current = null
    }
  })

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{`${place(placeOf(s))} · ${difference}`}</bdi>}
      icon="tick-circle"
      width={W}
      primary={
        <Button onClick={save} loading={saving}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("counted")}>
          <bdi>{sar(counted)}</bdi>
        </Shown>
        <Shown label={t("difference")}>
          <bdi className={cn(diff < 0 && "text-destructive", diff > 0 && "text-warning")}>{diff === 0 ? sar(0) : `${difference} · ${t(diff < 0 ? "short" : "over")}`}</bdi>
        </Shown>
      </div>
      {s.cashier_note && (
        <Shown label={t("noteOf", { name: firstOf(s.cashier) })}>
          <bdi>{s.cashier_note}</bdi>
        </Shown>
      )}
      {diff !== 0 && (
        <Field label={t(diff < 0 ? "shortfall" : "overage")} required error={tried ? errDecision : undefined}>
          {(c) => (
            <div role="radiogroup" aria-describedby={c["aria-describedby"]} className={cn("grid gap-1 rounded-lg bg-muted p-1", options.length === 3 ? "grid-cols-3" : options.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
              {options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={decision === o.id}
                  onClick={() => {
                    setDecision(o.id)
                    setProblem(null)
                  }}
                  className={cn("h-8 rounded-md px-1.5 text-xs whitespace-nowrap text-muted-foreground outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-2 sm:text-sm", decision === o.id && "bg-card font-medium text-foreground shadow-xs")}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}
      <Field label={t("note")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {(problem || (tried && errDecision)) && <Note tone="destructive">{problem ?? errDecision}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Return to cashier */

/** Return to cashier: what to fix. Ask for a recount opens it filled in. The SMS waits for the outside service, so it is off and says so. */
export function ReturnLive({ shift: s, recount, onOpenChange, onDone, onStale }: Props & { recount: boolean }) {
  const t = useTranslations("treasury.dlg.ret")
  const tl = useTranslations("treasury.handoverLive")
  const ts = useTranslations("treasury.shift")
  const tt = useTranslations("treasury.toast")
  const ta = useTranslations("treasury.actions")
  const { who, firstOf, place } = useLiveText()
  const [fix, setFix] = React.useState(recount ? t("recountFix") : "")
  const [problem, setProblem] = React.useState<string | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const smsId = React.useId()
  const latest = React.useRef<(() => void) | null>(null)
  const refused = useRefused({ onOpenChange, onStale }, latest)
  const errFix = fix.trim() ? undefined : t("errFix")
  const name = firstOf(s.cashier)

  const save = () => {
    setTried(true)
    if (errFix || saving) return
    setProblem(null)
    setSaving(true)
    returnTreasuryShift(s.no, fix.trim()).then(
      (res) => {
        toast.success(tt("returned", { name }), { description: tl("seesNote", { name }) })
        onDone(res.data)
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.code === "cashier_busy") return setProblem(ts("cashierBusy", { name: who(s.cashier) }))
        refused(e)
      }
    )
  }

  React.useEffect(() => {
    latest.current = save
    return () => {
      latest.current = null
    }
  })

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={`${place(placeOf(s))} · ${who(s.cashier)}`}
      icon="arrow-swap-horizontal"
      width={W}
      primary={
        <Button onClick={save} loading={saving}>
          {t("submit")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
    >
      <Field label={t("fix")} required error={tried ? errFix : undefined}>
        <Textarea rows={3} maxLength={500} placeholder={t("fixPh")} value={fix} onChange={(e) => setFix(e.target.value)} />
      </Field>
      <Unavailable reason="thirdParty" align="start">
        <div className="flex items-center gap-2">
          <Checkbox id={smsId} checked={false} disabled />
          <Label htmlFor={smsId} className="font-normal">
            {t("sms", { name })}
          </Label>
        </div>
      </Unavailable>
      {(problem || (tried && errFix)) && <Note tone="destructive">{problem ?? errFix}</Note>}
    </ResponsiveDialog>
  )
}
