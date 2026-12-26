"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  approveTreasuryVoucher,
  createTreasuryVoucher,
  downloadTreasuryVoucherFile,
  getTreasuryVoucher,
  rejectTreasuryVoucher,
  type ApiTreasuryApprover,
  type ApiTreasuryLookups,
  type ApiTreasuryVoucher,
  type ApiTreasuryVoucherType,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FileLink, FilePick } from "./file-pick"
import { treasuryCan } from "./frame"
import { clock, halalasOf, useLiveText, useSaveKey } from "./live-parts"
import { CodeLine, KvRows, Note } from "./parts"

const WIDTH = "sm:max-w-140"
/** What each status is called in the messages. */
const STATUS = { to_approve: "toApprove", paid: "paid", done: "done", rejected: "rejected" } as const

/** Who approves a payment of this amount, from the clinic's Approval limits; without an amount, the last one in the line. */
function useLimitNote(approvers: ApiTreasuryApprover[]) {
  const t = useTranslations("treasuryCash.vouchers.live")
  const { sar } = useLiveText()
  return (amount: number | null) => {
    const i = amount === null ? approvers.length - 1 : approvers.findIndex((a) => a.limit === null || amount <= a.limit)
    const found = i < 0 ? undefined : approvers[i]
    if (found && found.limit !== null) return t("under", { role: found.role, amount: sar(found.limit) })
    const below = (i < 0 ? approvers : approvers.slice(0, i)).findLast((a) => a.limit !== null)?.limit ?? null
    const role = found?.role ?? "admin"
    return below === null ? t("any", { role }) : t("over", { role, amount: sar(below) })
  }
}

/** The words of a refusal, or null when it is not one of ours (the save failed). */
function useRefusal() {
  const t = useTranslations("treasuryCash.vouchers.live")
  const td = useTranslations("treasuryCash.dialog")
  const { sar, named } = useLiveText()
  return (e: unknown, treasury: string): string | null => {
    if (!(e instanceof ApiError)) return null
    switch (e.code) {
      case "no_open_shift":
        return td("noShift", { treasury })
      case "not_enough_cash":
        return e.cash ? td("notEnough", { treasury: named(e.cash), amount: sar(e.cash.available) }) : null
      case "already_decided":
        return t("alreadyDecided")
      case "own_request":
        return t("ownRequest")
      case "no_limit":
        return t("noLimit")
      case "over_limit":
        return t("overLimit")
      case "unknown_treasury":
        return t("unknownTreasury")
      case "unknown_category":
        return t("unknownCategory")
      default:
        return null
    }
  }
}

/** "the main treasury" / "Counter 1" in a sentence. */
function useInSentence() {
  const tt = useTranslations("treasuryCash.toast")
  const { named } = useLiveText()
  return (x: ApiTreasuryVoucher["treasury"]) => (x.kind === "main" ? tt("mainTreasury") : named(x))
}

/* ================================================================== New voucher */

/**
 * New voucher on the real API: type, amount, treasury, reason, category, who it is for and a file. A payment goes for approval, a receipt goes into the
 * treasury's open shift at once. A refused or failed save keeps the dialog and what was typed.
 */
export function NewVoucherLive({
  lookups,
  approvers,
  treasury: wanted,
  onOpenChange,
  onSaved,
}: {
  lookups: ApiTreasuryLookups
  approvers: ApiTreasuryApprover[]
  treasury: number | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const t = useTranslations("treasuryCash.dialog.newVoucher")
  const tt = useTranslations("treasuryCash.toast")
  const tv = useTranslations("treasuryCash.vouchers.live")
  const ta = useTranslations("treasury.actions")
  const { ar, sar, named } = useLiveText()
  const inSentence = useInSentence()
  const limitNote = useLimitNote(approvers)
  const refusal = useRefusal()
  const saveKey = useSaveKey()
  const [type, setType] = React.useState<ApiTreasuryVoucherType>("payment")
  const [amount, setAmount] = React.useState("")
  const [treasury, setTreasury] = React.useState(() => String((lookups.treasuries.find((x) => x.id === wanted) ?? lookups.treasuries.find((x) => x.kind === "main") ?? lookups.treasuries[0])?.id ?? ""))
  const [reason, setReason] = React.useState("")
  const [category, setCategory] = React.useState("")
  const [party, setParty] = React.useState("")
  const [file, setFile] = React.useState<File | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)

  const place = lookups.treasuries.find((x) => String(x.id) === treasury)
  const kind = lookups.voucher_categories.find((x) => String(x.id) === category)
  const typed = halalasOf(amount)
  const halalas = typed !== null && typed > 0 ? typed : null
  const isPay = type === "payment"
  const errs = {
    amount: halalas === null ? t("errAmount") : undefined,
    reason: !reason.trim() ? t("errReason") : undefined,
    category: !kind ? tv("errCategory") : undefined,
    party: !party.trim() ? t("errParty") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)

  const save = () => {
    setTried(true)
    if (saving || halalas === null || !place || !kind || invalid) return
    setRefused(null)
    setSaving(true)
    const fields = { type, amount: halalas, treasury_id: place.id, category_id: kind.id, reason: reason.trim(), party: party.trim() }
    const key = saveKey(JSON.stringify([fields, file && [file.name, file.size, file.lastModified]]))
    createTreasuryVoucher({ ...fields, save_key: key }, file).then(
      ({ data: v }) => {
        if (v.waits_for) toast.success(tt("voucherSent", { id: v.no }), { description: tv("waiting", { role: v.waits_for.role }) })
        else toast.success(tt("receiptRecorded", { id: v.no }), { description: tt("receiptIn", { amount: sar(v.amount), treasury: inSentence(v.treasury) }) })
        onOpenChange(false)
        onSaved()
      },
      (e: unknown) => {
        setSaving(false)
        const known = refusal(e, named(place))
        if (known) return setRefused(known)
        toast.error(tv("saveFailed"), { description: tv("failedText"), retry: save })
      }
    )
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="receipt-text"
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
          {isPay ? t("send") : t("record")}
        </Button>
      }
    >
      <Field label={t("type")} required>
        {() => (
          <Segmented
            aria-label={t("type")}
            value={type}
            onValueChange={(v) => {
              setType(v)
              setRefused(null)
            }}
            options={[
              { value: "payment", label: t("payment") },
              { value: "receipt", label: t("receipt") },
            ]}
            className="w-full *:flex-1"
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
        <Field label={t("treasury")} required>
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
                {lookups.treasuries.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {named(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("reason")} required error={tried ? errs.reason : undefined}>
          <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label={tv("category")} required error={tried ? errs.category : undefined}>
          {(c) => (
            <Select
              value={category}
              onValueChange={(v) => {
                setCategory(v)
                setRefused(null)
              }}
            >
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder={tv("pickCategory")} />
              </SelectTrigger>
              <SelectContent>
                {lookups.voucher_categories.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {named(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={isPay ? t("paidTo") : t("receivedFrom")} required error={tried ? errs.party : undefined}>
          <Input value={party} maxLength={120} onChange={(e) => setParty(e.target.value)} />
        </Field>
        <FilePick label={t("attachment")} empty={t("attach")} value={file} onChange={setFile} />
      </div>
      {tried && invalid ? (
        <Note tone="destructive">{t("fix")}</Note>
      ) : refused ? (
        <Note tone="destructive">{refused}</Note>
      ) : isPay ? (
        <Note>{limitNote(halalas)}</Note>
      ) : (
        place && <Note>{t("receiptNote", { treasury: inSentence(place) })}</Note>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== One voucher */

/**
 * Review (approve or reject) for a person who may decide this voucher, and the same voucher to read for everybody else. It opens with the row and reads the
 * voucher again, so one decided meanwhile shows its decision.
 */
export function VoucherLive({ row, onOpenChange, onDecided }: { row: ApiTreasuryVoucher; onOpenChange: (open: boolean) => void; onDecided: () => void }) {
  const t = useTranslations("treasuryCash.dialog.approveVoucher")
  const td = useTranslations("treasuryCash.dialog")
  const tv = useTranslations("treasuryCash.vouchers")
  const tl = useTranslations("treasuryCash.vouchers.live")
  const tt = useTranslations("treasuryCash.toast")
  const tm = useTranslations("treasury")
  const { sar, who, firstOf, named } = useLiveText()
  const dates = useDates()
  const inSentence = useInSentence()
  const refusal = useRefusal()
  const [v, setV] = React.useState(row)
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null)
  const [refused, setRefused] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getTreasuryVoucher(row.id, ctl.signal).then(
      (res) => {
        if (!ctl.signal.aborted) setV(res.data)
      },
      // The row is already on screen; approving checks everything on the server again.
      () => undefined
    )
    return () => ctl.abort()
  }, [row.id, tick])

  const decide = (kind: "approve" | "reject") => {
    if (busy) return
    const text = note.trim()
    if (kind === "reject" && !text) return setTried(true)
    setRefused(null)
    setBusy(kind)
    const call = kind === "approve" ? approveTreasuryVoucher(v.id, text || null) : rejectTreasuryVoucher(v.id, text)
    call.then(
      ({ data }) => {
        if (kind === "reject") toast.success(tt("rejected"), { description: tt("backTo", { name: firstOf(data.asked_by) }) })
        else toast.success(tt("approved"), { description: tt(data.type === "payment" ? "paidFrom" : "receivedIn", { amount: sar(data.amount), treasury: inSentence(data.treasury) }) })
        onOpenChange(false)
        onDecided()
      },
      (e: unknown) => {
        setBusy(null)
        const known = refusal(e, named(v.treasury))
        if (!known) return toast.error(tl("decisionFailed"), { description: tl("failedText"), retry: () => decide(kind) })
        setRefused(known)
        if (e instanceof ApiError && e.code === "already_decided") {
          setTick((n) => n + 1)
          onDecided()
        }
      }
    )
  }

  const pending = v.status === "to_approve"
  const review = pending && v.can_decide && treasuryCan("approve")
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [t("reason"), <bdi key="r">{v.reason}</bdi>],
    [tl("category"), named(v.category)],
    [v.type === "payment" ? t("paidTo") : t("receivedFrom"), <bdi key="p">{v.party}</bdi>],
    [t("askedBy"), `${who(v.asked_by)} · ${v.asked_today ? clock(v.asked_at) : dates.dayMonth(v.asked_at)}`],
    [t("attachment"), v.file_name ? <FileLink key="f" name={v.file_name} load={() => downloadTreasuryVoucherFile(v.id)} /> : t("none")],
  ]
  if (!review) {
    rows.push([td("status"), tv(`status.${STATUS[v.status]}`), v.status === "rejected" || pending ? "warning" : "success"])
    if (v.status === "rejected" && v.decision_note) rows.push([t("rejectedWhy"), <bdi key="w">{v.decision_note}</bdi>])
    if (v.decided_by && v.type === "payment" && v.status === "paid") rows.push([t("approvedBy"), named(v.decided_by)])
    rows.push([tv("col.treasury"), v.treasury.kind === "main" ? tm("mainShort") : named(v.treasury)])
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="clipboard-tick"
      title={review ? t("title") : t("viewTitle")}
      description={<CodeLine code={v.no}>{sar(v.amount)}</CodeLine>}
      width={WIDTH}
      secondary={
        review ? (
          <Button variant="outline" onClick={() => decide("reject")} loading={busy === "reject"} disabled={busy === "approve"}>
            {t("reject")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {td("close")}
          </Button>
        )
      }
      primary={
        review ? (
          <Button onClick={() => decide("approve")} loading={busy === "approve"} disabled={busy === "reject"}>
            {v.type === "payment" ? t("approvePay") : t("approve")}
          </Button>
        ) : undefined
      }
    >
      <KvRows boxed rows={rows} />
      {review && (
        <Field label={td("yourNote")} error={tried && !note.trim() ? t("errReject", { name: firstOf(v.asked_by) }) : undefined}>
          <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={td("optional")} />
        </Field>
      )}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}
