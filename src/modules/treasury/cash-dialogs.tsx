"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { Bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TODAY, TREASURER, TREASURIES, shiftExpected, type PersonId, type TreasuryId } from "./data"
import { custodyLeft, voucherApprover } from "./rules"
import { openShiftOf, useShifts } from "./store"
import { BANKS, RECENT_FILES, STAFF, bank, type BankId, type VoucherType } from "./cash-data"
import { approveVoucher, confirmDeposit, custodyStatus, giveCustody, recordDeposit, rejectVoucher, remindCustody, sendVoucher, settleCustody, useCashSeq, useCustody, useDeposits, useVouchers, who } from "./cash-store"
import { CodeLine, KvRows, Note, usePicker, useTreasuryText } from "./parts"

/* Treasury cash dialogs (Figma "Treasury · Overlays"): desktop / tablet = centred dialog (560), mobile = bottom sheet. Every
 * confirm swaps to its toast. Errors show on the fields plus a destructive strip, never as a toast. */

type Open = { open: boolean; onOpenChange: (open: boolean) => void }
const WIDTH = "sm:max-w-140"
const toDate = (iso: string) => (iso ? new Date(`${iso}T12:00`) : undefined)
const fromDate = (d: Date | undefined) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "")

const parseMoney = (s: string) => {
  const v = s.trim().replace(/,/g, "").replace(/^(SAR\s*)/i, "").replace(/\s*ر\.س$/, "")
  return /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : NaN
}
/** "للراجحي" / "للخزينة الرئيسية" (Arabic "to" joins the word); English gets "Al Rajhi" / "the main treasury". */
const toAr = (name: string) => (name.startsWith("ال") ? `لل${name.slice(2)}` : `ل${name}`)

function useText() {
  const tt = useTranslations("treasuryCash.toast")
  const x = useTreasuryText()
  /** "the main treasury" / "Counter 1" in a sentence. */
  const inSentence = (id: TreasuryId) => (id === "main" ? tt("mainTreasury") : x.treasury(id))
  return { ...x, inSentence }
}

/** Dialog footer buttons; `flow` / `secondaryFlow` are the guided-workflow hooks (`data-flow`) on them. */
function Footer({ onCancel, primary, label, secondaryLabel, onSecondary, disabled, flow, secondaryFlow }: { onCancel: () => void; primary?: () => void; label?: string; secondaryLabel?: string; onSecondary?: () => void; disabled?: boolean; flow?: string; secondaryFlow?: string }) {
  const t = useTranslations("treasury.actions")
  return {
    secondary: (
      <Button data-flow={secondaryFlow} variant="outline" onClick={onSecondary ?? onCancel}>
        {secondaryLabel ?? t("cancel")}
      </Button>
    ),
    primary: primary ? (
      <Button data-flow={flow} onClick={primary} disabled={disabled}>
        {label}
      </Button>
    ) : undefined,
  }
}

function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}

/** File chooser that looks like the design's select ("receipt-0412.pdf ⌄"): shows the chosen name, opens the file picker. */
function FilePick({ value, onChange, placeholder, accept, id, ...aria }: { value?: string; onChange: (name: string | undefined) => void; placeholder: string; accept?: string; id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button"
        id={id}
        {...aria}
        onClick={() => ref.current?.click()}
        className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 text-start text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Icon name="attach-circle" size={16} className="shrink-0 text-muted-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", value ? "text-foreground" : "text-muted-foreground")}>
          <bdi>{value ?? placeholder}</bdi>
        </span>
        <Icon name="arrow-down" size={16} className="shrink-0 text-muted-foreground" />
      </button>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => onChange(e.target.files?.[0]?.name ?? value)} />
    </>
  )
}

function TreasurySelect({ value, onChange, label, only, flow }: { value: TreasuryId; onChange: (v: TreasuryId) => void; label: string; only?: TreasuryId[]; flow?: string }) {
  const { b } = useTreasuryText()
  const list = TREASURIES.filter((t) => !only || only.includes(t.id))
  return (
    <Field label={label} required>
      {(c) => (
        <Select value={value} onValueChange={(v) => onChange(v as TreasuryId)}>
          <SelectTrigger {...c} data-flow={flow} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {list.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {b(t.short)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

/** Does this treasury have an open shift right now (cash can only move through one)? */
function useHasShift() {
  const shifts = useShifts()
  return (t: TreasuryId) => !!openShiftOf(shifts, t)
}
/** Cash in a treasury's open shift right now (null without one): money out can't be more than this. */
function useCashIn() {
  const shifts = useShifts()
  return (t: TreasuryId) => {
    const sh = openShiftOf(shifts, t)
    return sh ? shiftExpected(sh) : null
  }
}

/* ================================================================== New voucher */

/** New voucher: payment or receipt · amount · treasury · reason · paid to · attachment. A payment goes for approval (branch
 * manager up to SAR 1,000, finance manager over); a receipt is recorded at once. */
export function NewVoucherDialog({ open, onOpenChange }: Open) {
  const t = useTranslations("treasuryCash.dialog.newVoucher")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const { money, treasuryFull, inSentence, treasury, ar } = useText()
  const picker = usePicker()
  const hasShift = useHasShift()
  const [type, setType] = React.useState<VoucherType>("payment")
  const [amount, setAmount] = React.useState("")
  const [tr, setTr] = React.useState<TreasuryId>(picker === "all" ? "main" : picker)
  const [reason, setReason] = React.useState("")
  const [party, setParty] = React.useState("")
  const [file, setFile] = React.useState<string | undefined>()
  const [tried, setTried] = React.useState(false)
  const [noShift, setNoShift] = React.useState(false)
  const n = parseMoney(amount)
  const errs = { amount: !(n > 0) ? t("errAmount") : undefined, reason: !reason.trim() ? t("errReason") : undefined, party: !party.trim() ? t("errParty") : undefined }
  const invalid = Object.values(errs).some(Boolean)
  const isPay = type === "payment"
  const submit = () => {
    setTried(true)
    if (invalid) return
    if (!isPay && !hasShift(tr)) return setNoShift(true)
    const text = (s: string): Bi => ({ en: s.trim(), ar: s.trim() })
    const r = sendVoucher({ type, treasury: tr, amount: n, reason: text(reason), party: text(party), attachment: file, askedBy: TREASURER })
    if (!r) return setNoShift(true)
    if (isPay) toast.success(tt("voucherSent", { id: r.id }), { description: r.approver === "financeManager" ? tt("waitingFinance") : tt("waitingBranch") })
    else toast.success(tt("receiptRecorded", { id: r.id }), { description: tt("receiptIn", { amount: money(n, { whole: Number.isInteger(n) }), treasury: inSentence(tr) }) })
    onOpenChange(false)
  }
  const a = Footer({ onCancel: () => onOpenChange(false), primary: submit, label: isPay ? t("send") : t("record"), flow: "tr-nv-save" })
  const over = n > 0 && voucherApprover(n) === "financeManager"
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} icon="receipt-text" title={t("title")} description={treasuryFull(tr)} width={WIDTH} {...a}>
      <Field label={t("type")} required>
        {() => (
          <div data-flow="tr-nv-type">
            <Segmented
              aria-label={t("type")}
              value={type}
              onValueChange={(v) => (setType(v), setNoShift(false))}
              options={[
                { value: "payment" as VoucherType, label: t("payment") },
                { value: "receipt" as VoucherType, label: t("receipt") },
              ]}
              className="w-full *:flex-1"
            />
          </div>
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input data-flow="tr-nv-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
        <TreasurySelect flow="tr-nv-treasury" label={t("treasury")} value={tr} onChange={(v) => (setTr(v), setNoShift(false))} />
      </div>
      <Field label={t("reason")} required error={tried ? errs.reason : undefined}>
        <Input data-flow="tr-nv-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={isPay ? t("paidTo") : t("receivedFrom")} required error={tried ? errs.party : undefined}>
          <Input data-flow="tr-nv-party" value={party} onChange={(e) => setParty(e.target.value)} />
        </Field>
        <Field label={t("attachment")}>
          {(c) => (
            <Select value={file ?? "__none"} onValueChange={(v) => setFile(v === "__none" ? undefined : v)}>
              <SelectTrigger {...c} data-flow="tr-nv-file" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">{t("noFile")}</SelectItem>
                {[...new Set([...(file ? [file] : []), ...RECENT_FILES])].map((f) => (
                  <SelectItem key={f} value={f}>
                    <bdi>{f}</bdi>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {tried && invalid ? (
        <Note tone="destructive">{t("fix")}</Note>
      ) : noShift ? (
        <Note tone="destructive">{td("noShift", { treasury: treasury(tr) })}</Note>
      ) : !isPay ? (
        <Note>{t("receiptNote", { treasury: inSentence(tr) })}</Note>
      ) : (
        <Note>{over || !(n > 0) ? t("over") : t("under")}</Note>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== Approve voucher */

/** Approve voucher (Review) — or the read-only voucher (View): reason · paid to · asked by · attachment · your note.
 * Reject sends it back with your note as the reason; Approve and pay takes the cash out of the voucher's treasury. */
export function VoucherDialog({ id, open, onOpenChange }: Open & { id: string }) {
  const t = useTranslations("treasuryCash.dialog.approveVoucher")
  const td = useTranslations("treasuryCash.dialog")
  const tv = useTranslations("treasuryCash.vouchers")
  const tt = useTranslations("treasuryCash.toast")
  const { b, money, inSentence, treasury, treasuryShort } = useText()
  const v = useVouchers().find((x) => x.id === id)
  const cashIn = useCashIn()
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [noShift, setNoShift] = React.useState(false)
  const [short, setShort] = React.useState(false)
  if (!v) return null
  const pending = v.status === "toApprove"
  const asker = who(v.askedBy)
  const amt = money(v.amount, { whole: Number.isInteger(v.amount) })
  const text = (s: string): Bi | undefined => (s.trim() ? { en: s.trim(), ar: s.trim() } : undefined)
  const approve = () => {
    const cash = cashIn(v.treasury)
    if (v.type === "payment" && cash !== null && v.amount > cash) return setShort(true)
    if (!approveVoucher(v.id, text(note))) return setNoShift(true)
    toast.success(tt("approved"), { description: v.type === "payment" ? tt("paidFrom", { amount: amt, treasury: inSentence(v.treasury) }) : tt("receivedIn", { amount: amt, treasury: inSentence(v.treasury) }) })
    onOpenChange(false)
  }
  const reject = () => {
    setTried(true)
    const r = text(note)
    if (!r) return
    rejectVoucher(v.id, r)
    toast.success(tt("rejected"), { description: tt("backTo", { name: b(asker.first) }) })
    onOpenChange(false)
  }
  const a = pending
    ? Footer({ onCancel: () => onOpenChange(false), primary: approve, label: v.type === "payment" ? t("approvePay") : t("approve"), secondaryLabel: t("reject"), onSecondary: reject, flow: "tr-va-approve", secondaryFlow: "tr-va-reject" })
    : Footer({ onCancel: () => onOpenChange(false), secondaryLabel: td("close") })
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [t("reason"), b(v.reason)],
    [v.type === "payment" ? t("paidTo") : t("receivedFrom"), b(v.party)],
    [t("askedBy"), `${b(asker.name)} · ${v.at}`],
    [t("attachment"), v.attachment ? <bdi key="f">{v.attachment}</bdi> : t("none")],
  ]
  if (!pending) {
    rows.push([td("status"), v.status === "rejected" ? tv("status.rejected") : tv(`status.${v.status}`), v.status === "rejected" ? "warning" : "success"])
    if (v.rejectReason) rows.push([t("rejectedWhy"), b(v.rejectReason)])
    if (v.approvedBy && v.status !== "rejected") rows.push([t("approvedBy"), b(who(v.approvedBy).name)])
    rows.push([tv("col.treasury"), treasuryShort(v.treasury)])
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="clipboard-tick"
      title={pending ? t("title") : t("viewTitle")}
      description={<CodeLine code={v.id}>{amt}</CodeLine>}
      width={WIDTH}
      {...a}
    >
      <div data-flow="tr-va-summary">
        <KvRows boxed rows={rows} />
      </div>
      {pending && (
        <Field label={td("yourNote")} error={tried && !note.trim() ? t("errReject", { name: b(asker.first) }) : undefined}>
          <Input data-flow="tr-va-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={td("optional")} />
        </Field>
      )}
      {noShift && <Note tone="destructive">{td("noShift", { treasury: treasury(v.treasury) })}</Note>}
      {short && <Note tone="destructive">{td("notEnough", { treasury: treasury(v.treasury), amount: money(cashIn(v.treasury) ?? 0, { whole: true }) })}</Note>}
    </ResponsiveDialog>
  )
}

/* ================================================================== Record a deposit */

/** Record a deposit (Deposits › Deposit / New deposit, and the Overview's deposit row): cash to deposit · counted by · slip
 * number · bank account · slip photo. The cash leaves the treasury and shows in transit until the bank confirms it. */
export function RecordDepositDialog({ depositId, open, onOpenChange }: Open & { depositId?: string }) {
  const t = useTranslations("treasuryCash.dialog.deposit")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const { b, money, name, treasuryShort, treasury, ar } = useText()
  const deposits = useDeposits()
  const seq = useCashSeq()
  const shifts = useShifts()
  const due = deposits.find((x) => (depositId ? x.id === depositId : x.status === "due"))
  const from: TreasuryId = due?.from ?? "main"
  const shift = openShiftOf(shifts, from)
  const cashNow = shift ? shiftExpected(shift) : 0
  const [amount, setAmount] = React.useState(due ? "" : cashNow > 0 ? String(cashNow) : "")
  const [slip, setSlip] = React.useState("")
  const [acct, setAcct] = React.useState<BankId>(due?.bank ?? "rajhi")
  const [photo, setPhoto] = React.useState<string | undefined>()
  const [tried, setTried] = React.useState(false)
  const [noShift, setNoShift] = React.useState(false)
  const value = due ? due.amount : parseMoney(amount)
  const id = due?.id ?? `DP-2612-${String(seq.dp).padStart(3, "0")}`
  const errs = {
    slip: !/^\d{4,12}$/.test(slip.trim()) ? t("errSlip") : undefined,
    amount: !(value > 0) ? t("errAmount") : shift && value > cashNow ? td("notEnough", { treasury: treasury(from), amount: money(cashNow, { whole: true }) }) : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  const submit = () => {
    setTried(true)
    if (invalid) return
    const r = recordDeposit({ id: due?.id, from, amount: value, bank: acct, slipNo: slip.trim(), slipPhoto: photo })
    if (!r) return setNoShift(true)
    const bankName = b(bank(acct).short)
    toast.success(tt("depositRecorded"), { description: tt("inTransitTo", { amount: money(value, { whole: Number.isInteger(value) }), bank: ar ? toAr(bankName) : bankName }) })
    onOpenChange(false)
  }
  const a = Footer({ onCancel: () => onOpenChange(false), primary: submit, label: t("record"), flow: "tr-rd-save" })
  const rows: [React.ReactNode, React.ReactNode][] = [[t("cash"), money(value > 0 ? value : 0, { whole: true })]]
  if (due?.countedBy) rows.push([t("countedBy"), `${name(due.countedBy)} · ${due.countedAt}`])
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} icon="bank" title={t("title")} description={<CodeLine code={id}>{treasuryShort(from)}</CodeLine>} width={WIDTH} {...a}>
      {due ? (
        <>
          <div data-flow="tr-rd-summary">
            <KvRows boxed rows={rows} />
          </div>
          {tried && errs.amount && <Note tone="destructive">{errs.amount}</Note>}
        </>
      ) : (
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input data-flow="tr-rd-summary" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("slipNo")} required error={tried ? errs.slip : undefined}>
          <Input data-flow="tr-rd-slip" inputMode="numeric" dir="ltr" value={slip} onChange={(e) => setSlip(e.target.value)} />
        </Field>
        <Field label={t("account")} required>
          {(c) => (
            <Select value={acct} onValueChange={(v) => setAcct(v as BankId)}>
              <SelectTrigger {...c} data-flow="tr-rd-account" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BANKS.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {t("accountOpt", { bank: b(x.short), last4: x.last4 })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div data-flow="tr-rd-photo">
        <Field label={t("photo")}>{(c) => <FilePick {...c} value={photo} onChange={setPhoto} placeholder={t("upload")} accept="image/*,application/pdf" />}</Field>
      </div>
      {tried && invalid ? <Note tone="destructive">{td("newVoucher.fix")}</Note> : noShift ? <Note tone="destructive">{td("noShift", { treasury: treasury(from) })}</Note> : <Note>{t("note")}</Note>}
    </ResponsiveDialog>
  )
}

/** A recorded deposit (View): account, amount, slip, status; in transit → enter the bank's reference to confirm it. */
export function DepositDialog({ id, open, onOpenChange }: Open & { id: string }) {
  const t = useTranslations("treasuryCash.dialog.deposit")
  const td = useTranslations("treasuryCash.dialog")
  const tl = useTranslations("treasuryCash.deposits")
  const tt = useTranslations("treasuryCash.toast")
  const { b, money, treasuryShort, weekday } = useText()
  const d = useDeposits().find((x) => x.id === id)
  const [ref, setRef] = React.useState("")
  const [tried, setTried] = React.useState(false)
  if (!d) return null
  const transit = d.status === "inTransit"
  const err = !/^\d{5,12}$/.test(ref.trim()) ? t("errRef") : undefined
  const confirm = () => {
    setTried(true)
    if (err) return
    confirmDeposit(d.id, ref.trim())
    toast.success(tt("depositConfirmed"), { description: tt("depositConfirmedText", { id: d.id, ref: ref.trim() }) })
    onOpenChange(false)
  }
  const a = transit ? Footer({ onCancel: () => onOpenChange(false), primary: confirm, label: t("confirm"), secondaryLabel: td("close"), flow: "tr-dd-confirm" }) : Footer({ onCancel: () => onOpenChange(false), secondaryLabel: td("close") })
  const bk = bank(d.bank)
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [tl("col.amount"), money(d.amount, { whole: true })],
    [tl("col.account"), <span key="a" className="flex flex-col items-end gap-0.5"><span>{b(bk.name)}</span><bdi dir="ltr" className="text-xs text-muted-foreground">{bk.iban}</bdi></span>],
    [t("from"), treasuryShort(d.from)],
    [t("slipNo"), d.slipNo ? <bdi key="s">{d.slipNo}</bdi> : tl("slip.notYet")],
    [td("status"), tl(`status.${d.status}`), d.status === "confirmed" ? "success" : "warning"],
  ]
  if (d.bankRef) rows.push([t("bankRef"), <bdi key="r">{d.bankRef}</bdi>])
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} icon="bank" title={t("viewTitle")} description={<CodeLine code={d.id}>{weekday(d.day)}</CodeLine>} width={WIDTH} {...a}>
      <div data-flow="tr-dd-summary">
        <KvRows boxed rows={rows} />
      </div>
      {transit && (
        <>
          <Field label={t("bankRef")} required error={tried ? err : undefined}>
            <Input data-flow="tr-dd-ref" inputMode="numeric" dir="ltr" value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
          <Note>{t("confirmNote")}</Note>
        </>
      )}
    </ResponsiveDialog>
  )
}

/* ================================================================== Give custody */

/** Give custody: amount · person · purpose · settle by · from · ask for receipts in the app. The cash leaves the treasury. */
export function GiveCustodyDialog({ open, onOpenChange }: Open) {
  const t = useTranslations("treasuryCash.dialog.give")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const { b, money, treasuryFull, treasury, weekday, ar } = useText()
  const [amount, setAmount] = React.useState("")
  const [personId, setPerson] = React.useState<PersonId>(STAFF[0].id)
  const [purpose, setPurpose] = React.useState("")
  const [due, setDue] = React.useState("2026-12-06")
  const [from, setFrom] = React.useState<TreasuryId>("main")
  const [ask, setAsk] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [noShift, setNoShift] = React.useState(false)
  const cashIn = useCashIn()
  const n = parseMoney(amount)
  const cash = cashIn(from)
  const errs = { amount: !(n > 0) ? t("errAmount") : cash !== null && n > cash ? td("notEnough", { treasury: treasury(from), amount: money(cash, { whole: true }) }) : undefined, purpose: !purpose.trim() ? t("errPurpose") : undefined, due: !due || due <= TODAY ? t("errDate") : undefined }
  const invalid = Object.values(errs).some(Boolean)
  const submit = () => {
    setTried(true)
    if (invalid) return
    const id = giveCustody({ person: personId, amount: n, purpose: { en: purpose.trim(), ar: purpose.trim() }, due, from })
    if (!id) return setNoShift(true)
    toast.success(tt("custodyGiven", { id }), { description: tt("givenText", { name: b(who(personId).name), amount: money(n, { whole: Number.isInteger(n) }), day: weekday(due) }) })
    onOpenChange(false)
  }
  const a = Footer({ onCancel: () => onOpenChange(false), primary: submit, label: t("give"), flow: "tr-gc-save" })
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} icon="user-tick" title={t("title")} description={treasuryFull(from)} width={WIDTH} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("amount")} required error={tried ? errs.amount : undefined}>
          <Input data-flow="tr-gc-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
        </Field>
        <Field label={t("person")} required>
          {(c) => (
            <Select value={personId} onValueChange={setPerson}>
              <SelectTrigger {...c} data-flow="tr-gc-person" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAFF.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {t("personOpt", { name: b(s.name), role: b(s.role) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("purpose")} required error={tried ? errs.purpose : undefined}>
        <Input data-flow="tr-gc-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <div data-flow="tr-gc-due">
          <Field label={t("settleBy")} required error={tried ? errs.due : undefined}>
            {(c) => <DatePicker {...c} value={toDate(due)} onChange={(d) => setDue(fromDate(d))} placeholder={weekday(due || TODAY)} className="w-full" />}
          </Field>
        </div>
        <TreasurySelect flow="tr-gc-from" label={t("from")} value={from} onChange={(v) => (setFrom(v), setNoShift(false))} />
      </div>
      <div data-flow="tr-gc-ask">
        <CheckRow checked={ask} onChange={setAsk}>
          {t("askReceipts")}
        </CheckRow>
      </div>
      {tried && invalid ? <Note tone="destructive">{td("newVoucher.fix")}</Note> : noShift ? <Note tone="destructive">{td("noShift", { treasury: treasury(from) })}</Note> : null}
    </ResponsiveDialog>
  )
}

/* ================================================================== Settle custody */

/** Settle custody (Settle) — or the read-only custody (View): given · receipts · left; the left over is returned in cash
 * (back into the treasury) or kept for next week. */
export function CustodyDialog({ id, open, onOpenChange }: Open & { id: string }) {
  const t = useTranslations("treasuryCash.dialog.settle")
  const td = useTranslations("treasuryCash.dialog")
  const tt = useTranslations("treasuryCash.toast")
  const tc = useTranslations("treasuryCash.custody")
  const { b, money, inSentence, treasury, weekday, date, ar } = useText()
  const c = useCustody().find((x) => x.id === id)
  const [left, setLeft] = React.useState<"returned" | "keep">("returned")
  const [note, setNote] = React.useState("")
  const [noShift, setNoShift] = React.useState(false)
  if (!c) return null
  const person = who(c.person)
  const g = person.f ? "f" : "m"
  const rest = custodyLeft(c.amount, c.spent)
  const restText = money(rest, { whole: Number.isInteger(rest) })
  const open_ = !c.settled
  // Overdue: the desktop table reminds from the row; phones open this sheet, so Remind is here too.
  const overdue = open_ && custodyStatus(c) === "overdue"
  const remind = () => {
    remindCustody(c.id)
    toast.success(tt("reminded", { name: b(person.first) }), { description: tt("remindText", { g, name: b(person.first), id: c.id }) })
    onOpenChange(false)
  }
  const settle = () => {
    if (!settleCustody(c.id, left, note.trim() ? { en: note.trim(), ar: note.trim() } : undefined)) return setNoShift(true)
    const description =
      rest <= 0
        ? tt("nothingLeft")
        : left === "returned"
          ? tt("backIn", { amount: restText, treasury: ar ? toAr(treasury(c.from)) : inSentence(c.from) })
          : tt("keepText", { amount: restText, name: b(person.first), day: weekday(new Date(Date.parse(TODAY) + 7 * 86_400_000).toISOString().slice(0, 10)) })
    toast.success(tt("custodySettled"), { description })
    onOpenChange(false)
  }
  const a = open_ ? Footer({ onCancel: () => onOpenChange(false), primary: settle, label: t("settle"), flow: "tr-cs-save" }) : Footer({ onCancel: () => onOpenChange(false), secondaryLabel: td("close") })
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [
    [t("given", { g }), money(c.amount, { whole: Number.isInteger(c.amount) })],
    [t("receipts"), t("receiptsVal", { amount: money(c.spent, { whole: Number.isInteger(c.spent) }), n: c.receipts })],
    [t("left"), restText, rest > 0 && open_ ? "warning" : undefined],
  ]
  if (!open_) {
    rows.unshift([t("purpose"), b(c.purpose)])
    rows.push([t("settled"), date(c.settled!), "success"])
  }
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      icon="security-user"
      title={open_ ? t("title") : t("viewTitle")}
      description={<CodeLine code={c.id}>{b(person.name)}</CodeLine>}
      width={WIDTH}
      {...a}
    >
      <div data-flow="tr-cs-summary">
        <KvRows boxed rows={rows} />
      </div>
      {open_ && rest > 0 && (
        <Field label={t("leftQ", { amount: restText })} required>
          {() => (
            <div data-flow="tr-cs-left">
            <Segmented
              aria-label={t("leftQ", { amount: restText })}
              value={left}
              onValueChange={setLeft}
              options={[
                { value: "returned" as const, label: t("returned") },
                { value: "keep" as const, label: t("keep") },
              ]}
              className="w-full *:flex-1"
            />
            </div>
          )}
        </Field>
      )}
      {open_ && (
        <Field label={td("yourNote")}>
          <Input data-flow="tr-cs-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={td("optional")} />
        </Field>
      )}
      {overdue && (
        <Button data-flow="tr-cs-remind" variant="outline" className="w-full" onClick={remind}>
          <Icon name="notification" size={16} />
          {tc("remind", { g })}
        </Button>
      )}
      {noShift && <Note tone="destructive">{td("noShift", { treasury: treasury(c.from) })}</Note>}
    </ResponsiveDialog>
  )
}
