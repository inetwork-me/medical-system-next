"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  confirmTreasuryDeposit,
  createTreasuryDeposit,
  downloadTreasuryDepositSlip,
  recordTreasuryDeposit,
  type ApiTreasuryBankAccount,
  type ApiTreasuryDeposit,
  type ApiTreasuryLookups,
} from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FilePick } from "./file-pick"
import { treasuryCan } from "./frame"
import { clock, halalasOf, riyadhToday, useLiveText } from "./live-parts"
import { CodeLine, KvRows, Note } from "./parts"

const WIDTH = "sm:max-w-140"
/** What each status is called in the messages. */
const STATUS = { due: "due", in_transit: "inTransit", confirmed: "confirmed" } as const

/** "ل" before an Arabic name, joined to its article. */
const toAr = (name: string) => (name.startsWith("ال") ? `لل${name.slice(2)}` : `ل${name}`)

/** The words of a refusal, or null when it is not one of ours (the save failed). */
function useRefusal() {
  const t = useTranslations("treasuryCash.deposits.live")
  const td = useTranslations("treasuryCash.dialog")
  const { sar, named } = useLiveText()
  return (e: unknown, treasury: string): string | null => {
    if (!(e instanceof ApiError)) return null
    switch (e.code) {
      case "no_open_shift":
        return td("noShift", { treasury })
      case "not_enough_cash":
        return e.cash ? td("notEnough", { treasury: named(e.cash), amount: sar(e.cash.available) }) : null
      case "slip_used":
        return t("slipUsed")
      case "unknown_account":
        return t("unknownAccount")
      case "unknown_treasury":
        return t("unknownTreasury")
      case "already_decided":
        return t("alreadyDone")
      case "own_request":
        return t("ownDeposit")
      default:
        return null
    }
  }
}

/* ================================================================== Record a deposit */

/**
 * Record a deposit on the real API: the due one with its counted cash, or a new one from the main treasury. The cash leaves the treasury and the deposit is
 * in transit until the bank confirms it. A refused or failed save keeps the dialog and what was typed.
 */
export function RecordDepositLive({ lookups, due, onOpenChange, onSaved }: { lookups: ApiTreasuryLookups; due: ApiTreasuryDeposit | null; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("treasuryCash.dialog.deposit")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const tv = useTranslations("treasuryCash.deposits.live")
  const tm = useTranslations("treasury")
  const { ar, sar, named, who } = useLiveText()
  const dates = useDates()
  const refusal = useRefusal()
  const accounts = lookups.bank_accounts
  const [amount, setAmount] = React.useState("")
  const [slip, setSlip] = React.useState("")
  const [account, setAccount] = React.useState(() => String((accounts.find((x) => x.id === due?.bank_account?.id) ?? accounts[0])?.id ?? ""))
  const [photo, setPhoto] = React.useState<File | null>(null)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)

  const from = due?.treasury ?? lookups.treasuries.find((x) => x.kind === "main")
  const bank = accounts.find((x) => String(x.id) === account)
  const bankName = (x: ApiTreasuryBankAccount) => (ar ? x.bank_ar : x.bank_en)
  const option = (x: ApiTreasuryBankAccount) => t("accountOpt", { bank: bankName(x), last4: x.iban_last4 })
  const typed = halalasOf(amount)
  const halalas = due ? due.amount : typed !== null && typed > 0 ? typed : null
  const number = slip.trim()
  const errs = { slip: !/^[0-9]{4,12}$/.test(number) ? t("errSlip") : undefined, amount: halalas === null ? t("errAmount") : undefined }
  const invalid = Object.values(errs).some(Boolean)

  const save = () => {
    setTried(true)
    if (saving || invalid || halalas === null || !from || !bank) return
    setRefused(null)
    setSaving(true)
    const fields = { bank_account_id: bank.id, slip_no: number }
    const call = due ? recordTreasuryDeposit(due.id, fields, photo) : createTreasuryDeposit({ ...fields, treasury_id: from.id, amount: halalas }, photo)
    call.then(
      ({ data }) => {
        toast.success(tt("depositRecorded"), { description: tt("inTransitTo", { amount: sar(data.amount), bank: ar ? toAr(bankName(bank)) : bankName(bank) }) })
        onOpenChange(false)
        onSaved()
      },
      (e: unknown) => {
        setSaving(false)
        const known = refusal(e, named(from))
        if (!known) return toast.error(tv("saveFailed"), { description: tv("failedText"), retry: save })
        setRefused(known)
        if (e instanceof ApiError && e.code === "already_decided") onSaved()
      }
    )
  }

  const place = from ? (from.kind === "main" ? tm("mainShort") : named(from)) : undefined
  const rows: [React.ReactNode, React.ReactNode][] = due ? [[t("cash"), sar(due.amount)]] : []
  if (due?.counted) {
    const at = due.counted.at
    rows.push([t("countedBy"), `${who(due.counted.by)} · ${at.slice(0, 10) === riyadhToday() ? clock(at) : dates.dayMonth(at)}`])
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="bank"
      title={t("title")}
      description={due ? <CodeLine code={due.no}>{place}</CodeLine> : place}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={save} loading={saving}>
          {t("record")}
        </Button>
      }
    >
      {due ? (
        <KvRows boxed rows={rows} />
      ) : (
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("slipNo")} required error={tried ? errs.slip : undefined}>
          <Input inputMode="numeric" dir="ltr" maxLength={12} value={slip} onChange={(e) => setSlip(e.target.value)} />
        </Field>
        <Field label={t("account")} required>
          {(c) => (
            <Select
              value={account}
              onValueChange={(v) => {
                setAccount(v)
                setRefused(null)
              }}
            >
              <SelectTrigger {...c} className="w-full">
                <SelectValue>{bank ? option(bank) : "—"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {accounts.map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {option(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <FilePick label={t("photo")} empty={t("upload")} value={photo} onChange={setPhoto} />
      {tried && invalid ? <Note tone="destructive">{td("newVoucher.fix")}</Note> : refused ? <Note tone="destructive">{refused}</Note> : <Note>{t("note")}</Note>}
    </ResponsiveDialog>
  )
}

/* ================================================================== One deposit */

const EXTENSION: Record<string, string> = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }

/** The slip number; pressing it downloads the photo or PDF of the slip. */
function SlipLink({ deposit }: { deposit: ApiTreasuryDeposit }) {
  const t = useTranslations("treasuryCash.file")
  const [busy, setBusy] = React.useState(false)
  const open = () => {
    if (busy) return
    setBusy(true)
    downloadTreasuryDepositSlip(deposit.id).then(
      (file) => {
        setBusy(false)
        saveBlob(file, `${deposit.no}${EXTENSION[file.type.split(";")[0]] ?? ""}`)
      },
      () => {
        setBusy(false)
        toast.error(t("openFailed"), { retry: open })
      }
    )
  }
  return (
    <button type="button" onClick={open} aria-busy={busy} className="cursor-pointer rounded-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <bdi>{deposit.slip_no}</bdi>
    </button>
  )
}

/** A deposit to read; one in transit is confirmed here with the bank's reference, by a person who may and did not record it. */
export function DepositLive({ row: d, onOpenChange, onConfirmed }: { row: ApiTreasuryDeposit; onOpenChange: (open: boolean) => void; onConfirmed: () => void }) {
  const t = useTranslations("treasuryCash.dialog.deposit")
  const td = useTranslations("treasuryCash.dialog")
  const tl = useTranslations("treasuryCash.deposits")
  const tv = useTranslations("treasuryCash.deposits.live")
  const tt = useTranslations("treasuryCash.toast")
  const tm = useTranslations("treasury")
  const { ar, sar, named, time12 } = useLiveText()
  const dates = useDates()
  const refusal = useRefusal()
  const [ref, setRef] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const mayConfirm = d.can_confirm && treasuryCan("approve")
  const number = ref.trim()
  const err = !/^[0-9]{5,12}$/.test(number) ? t("errRef") : undefined

  const confirm = () => {
    setTried(true)
    if (err || saving) return
    setRefused(null)
    setSaving(true)
    confirmTreasuryDeposit(d.id, number).then(
      ({ data }) => {
        toast.success(tt("depositConfirmed"), { description: tt("depositConfirmedText", { id: data.no, ref: data.bank_ref ?? number }) })
        onOpenChange(false)
        onConfirmed()
      },
      (e: unknown) => {
        setSaving(false)
        const known = refusal(e, named(d.treasury))
        if (!known) return toast.error(tv("confirmFailed"), { description: tv("failedText"), retry: confirm })
        setRefused(known)
        if (e instanceof ApiError && e.code === "already_decided") onConfirmed()
      }
    )
  }

  const account = d.bank_account
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [tl("col.amount"), sar(d.amount)],
    [
      tl("col.account"),
      account ? (
        <span key="a" className="flex flex-col items-end gap-0.5">
          <span>{ar ? account.bank_ar : account.bank_en}</span>
          <bdi dir="ltr" className="text-xs text-muted-foreground">{`···· ${account.iban_last4}`}</bdi>
        </span>
      ) : (
        "—"
      ),
    ],
    [t("from"), d.treasury.kind === "main" ? tm("mainShort") : named(d.treasury)],
    [t("slipNo"), d.slip_no ? d.has_slip ? <SlipLink key="s" deposit={d} /> : <bdi key="s">{d.slip_no}</bdi> : tl("slip.notYet")],
    [td("status"), tl(`status.${STATUS[d.status]}`), d.status === "confirmed" ? "success" : "warning"],
  ]
  if (d.bank_ref) rows.push([t("bankRef"), <bdi key="r">{d.bank_ref}</bdi>])
  const day = d.recorded_at ? `${dates.weekdayShort(d.recorded_at)} ${dates.dayMonth(d.recorded_at)}` : d.due_at ? tl("dueBy", { time: time12(clock(d.due_at)) }) : ""
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="bank"
      title={t("viewTitle")}
      description={<CodeLine code={d.no}>{day}</CodeLine>}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {td("close")}
        </Button>
      }
      primary={
        mayConfirm ? (
          <Button onClick={confirm} loading={saving}>
            {t("confirm")}
          </Button>
        ) : undefined
      }
    >
      <KvRows boxed rows={rows} />
      {mayConfirm && (
        <>
          <Field label={t("bankRef")} required error={tried ? err : undefined}>
            <Input inputMode="numeric" dir="ltr" maxLength={12} value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          {refused ? <Note tone="destructive">{refused}</Note> : <Note>{t("confirmNote")}</Note>}
        </>
      )}
    </ResponsiveDialog>
  )
}
