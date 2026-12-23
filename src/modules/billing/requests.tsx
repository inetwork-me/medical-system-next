"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { routeRequest, useLimits } from "@/lib/approval-limits"
import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { raiseRequest, useRequests, type RaiseResult } from "@/modules/treasury/checks-store"
import type { TreasuryRequest } from "@/modules/treasury/checks-data"
import { cashierOf } from "@/modules/treasury/store"
import { receiptNo, type Invoice, type Payment } from "./data"
import { round2, useMoney } from "./money"
import { ltrRun } from "./parts"
import { totals } from "./rules"
import { currentUser } from "./session"
import { useBillText } from "./text"

/* ------------------------------------------------------------------ the invoice as requests change it */

/**
 * v12.1: what the requests raised on an invoice (and its receipts) do to it. Nothing changes until approved: an approved
 * discount comes off what the patient pays; an approved cancellation takes that payment out of Paid (it stays in the log,
 * marked cancelled). Waiting ones only show as "waiting".
 */
export function useInvoiceRequests(inv: Invoice) {
  const all = useRequests()
  const receipts = inv.payments.map((_, i) => receiptNo(inv.no, i))
  const mine = all.filter((r) => r.target === inv.no || receipts.includes(r.target))
  const open = (r: TreasuryRequest) => r.status === "waiting" || r.status === "forwarded"
  const discounts = mine.filter((r) => r.type === "discount")
  const discountApproved = round2(discounts.filter((r) => r.status === "approved").reduce((n, r) => n + Math.abs(r.amount ?? 0), 0))
  const discountWaiting = discounts.find(open)
  const cancels = mine.filter((r) => r.type === "cancelReceipt")
  const cancelledReceipts = new Set(cancels.filter((r) => r.status === "approved").map((r) => r.target))
  const cancelWaiting = new Set(cancels.filter(open).map((r) => r.target))
  const tt = totals(inv)
  const cancelledPaid = round2(inv.payments.reduce((n, p, i) => n + (cancelledReceipts.has(receipts[i]) ? p.amount : 0), 0))
  const patientPays = round2(Math.max(0, tt.net.patient - discountApproved))
  const paid = round2(tt.paid - cancelledPaid)
  const balance = round2(Math.max(0, patientPays - (paid - tt.refunded)))
  return { mine, receipts, discountApproved, discountWaiting, cancelledReceipts, cancelWaiting, patientPays, paid, balance, copies: (receipt: string) => mine.filter((r) => r.type === "reprint" && r.target === receipt).length }
}

/** Who raises it: the desk's cashier on shift (Counter 1), else the signed-in user. */
const askedBy = () => cashierOf("billing")?.cashier ?? currentUser()?.key ?? "noura"

/** The toast's second line, by who decides it. */
function useRoutedText() {
  const t = useTranslations("billing.req")
  return (r: RaiseResult) => (r.to === "treasurer" ? t("toTreasury", { id: ltrRun(r.id) }) : r.to === "cashier" ? t("toNobody", { id: ltrRun(r.id) }) : t(r.to === "branchManager" ? "toManager" : "toFinance", { id: ltrRun(r.id) }))
}

/* ------------------------------------------------------------------ shared bits */

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"

function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm text-foreground">{children}</span>
    </div>
  )
}

function Strip({ tone = "info", icon, children }: { tone?: "info" | "warning" | "destructive"; icon: IconName; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm",
        tone === "info" && "bg-info-soft text-info-soft-foreground",
        tone === "warning" && "bg-warning-soft text-warning-soft-foreground",
        tone === "destructive" && "bg-destructive-soft text-destructive-soft-foreground"
      )}
    >
      <Icon name={icon} size={18} className="mt-px shrink-0" />
      <span className="min-w-0">{children}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ Ask for a discount */

type DiscKind = "10" | "15" | "amount"

/**
 * Ask for a discount (Invoice page › Payment): Patient pays · Approver (who the limits route it to) · Discount 10% · 15% ·
 * Amount, the amount, a reason. Creates DR-…; it waits in Treasury › Requests (or with the branch manager when Treasury is
 * hidden), and the invoice only changes once it's approved.
 */
export function AskDiscountDialog({ inv, onOpenChange }: Open & { inv: Invoice }) {
  const t = useTranslations("billing.req")
  const { b, patient } = useBillText()
  const money = useMoney()
  const routed = useRoutedText()
  const limits = useLimits()
  const state = useInvoiceRequests(inv)
  const base = state.patientPays
  const [kind, setKind] = React.useState<DiscKind>("10")
  const [amountText, setAmountText] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const pct = kind === "amount" ? undefined : Number(kind)
  const amount = pct !== undefined ? round2((base * pct) / 100) : Number(amountText.replace(/,/g, ""))
  const effPct = base > 0 ? (amount / base) * 100 : 100
  const treasury = isModuleEnabled("treasury")
  const role = routeRequest("discount", pct ?? effPct, { treasury })
  const cap = (r: "cashier" | "treasurer" | "branchManager") => {
    const l = limits.discount[r]
    return l.kind === "pct" ? l.value : 0
  }
  const approver =
    role === "cashier"
      ? t("approverNone", { pct: ltrRun(`${cap("cashier")}%`) })
      : role === "treasurer"
        ? t("approverTreasurer", { pct: ltrRun(`${cap("treasurer")}%`) })
        : role === "branchManager"
          ? t("approverManager", { pct: ltrRun(`${cap("branchManager")}%`) })
          : t("approverFinance")
  const errAmount = !(amount > 0) ? t("errAmount") : amount > base ? t("errOver", { amount: money(base) }) : undefined
  const errReason = !reason.trim() ? t("errReason") : undefined
  const p = patient(inv.patient)
  const submit = () => {
    setTried(true)
    if (errAmount || errReason) return
    const r = raiseRequest({
      type: "discount",
      source: "billing",
      target: inv.no,
      targetTotal: base,
      patient: p.name,
      pct,
      fixed: pct === undefined ? amount : undefined,
      amount: -amount,
      reason: { en: reason.trim(), ar: reason.trim() },
      askedBy: askedBy(),
    })
    toast.success(r.to === "cashier" ? t("discountApplied") : t("discountSent"), { description: routed(r) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("discountTitle")}
      description={<bdi>{t("sub", { no: ltrRun(inv.no), name: b(p.name) })}</bdi>}
      icon="receipt-discount"
      width={W}
      primary={
        <Button data-flow="bl-dr-send" onClick={submit}>
          {t("send")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
    >
      <div data-flow="bl-dr-summary" className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("patientPays")}>
          <bdi>{money(base)}</bdi>
        </Shown>
        <Shown label={t("approver")}>
          <bdi>{approver}</bdi>
        </Shown>
      </div>
      <Field label={t("discount")} required>
        {() => (
          <div data-flow="bl-dr-kind">
          <Segmented
            value={kind}
            onValueChange={(v) => setKind(v)}
            aria-label={t("discount")}
            className="w-full *:flex-1"
            options={[
              { value: "10" as DiscKind, label: ltrRun("10%") },
              { value: "15" as DiscKind, label: ltrRun("15%") },
              { value: "amount" as DiscKind, label: t("amount") },
            ]}
          />
          </div>
        )}
      </Field>
      <Field label={t("discountAmount")} required error={tried ? errAmount : undefined}>
        <Input
          inputMode="decimal"
          value={kind === "amount" ? amountText : amount.toFixed(2)}
          readOnly={kind !== "amount"}
          onChange={(e) => setAmountText(e.target.value)}
          startIcon={<span className="text-xs text-muted-foreground">{b({ en: "SAR", ar: "ر.س" })}</span>}
        />
      </Field>
      <Field label={t("reason")} required error={tried ? errReason : undefined}>
        <Input data-flow="bl-dr-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} />
      </Field>
      {tried && (errAmount || errReason) ? (
        <Strip tone="destructive" icon="warning-2">
          {errAmount ?? errReason}
        </Strip>
      ) : (
        <Strip icon="info-circle">{treasury ? t("discountNote") : t("discountNoteManager")}</Strip>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Reprint receipt */

type Why = "patient" | "lost" | "insurer"
const WHY: Record<Why, { en: string; ar: string }> = {
  patient: { en: "Patient asked for a copy", ar: "المريض طلب نسخة" },
  lost: { en: "Receipt was lost", ar: "الإيصال ضاع" },
  insurer: { en: "Insurer asked for a copy", ar: "التأمين طلب نسخة" },
}

/**
 * Reprint receipt (Invoice page › Payment): the receipt (no. · method), how often it was printed, why, "print COPY on it".
 * Every reprint is logged in Treasury › Requests; the 3rd copy needs the treasurer.
 */
export function ReprintDialog({ inv, onOpenChange }: Open & { inv: Invoice }) {
  const t = useTranslations("billing.req")
  const tm = useTranslations("billing.method")
  const { patient } = useBillText()
  const money = useMoney()
  const dates = useDates()
  const routed = useRoutedText()
  const state = useInvoiceRequests(inv)
  const i = inv.payments.length - 1
  const pay: Payment | undefined = inv.payments[i]
  const [why, setWhy] = React.useState<Why>("patient")
  const [copyMark, setCopyMark] = React.useState(true)
  const markId = React.useId()
  if (!pay) return null
  const rno = state.receipts[i]
  const printed = 1 + state.copies(rno)
  const copy = printed + 1
  const submit = () => {
    const r = raiseRequest({ type: "reprint", source: "billing", target: rno, patient: patient(inv.patient).name, reason: WHY[why], askedBy: askedBy(), copy })
    if (r.to === "cashier") toast.success(t("printed", { n: copy }), { description: t("printedSub") })
    else toast.success(t("copyAsked", { n: copy }), { description: routed(r) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("reprintTitle")}
      description={<bdi>{`${ltrRun(rno)} · ${money(pay.amount)}`}</bdi>}
      icon="printer"
      width={W}
      primary={
        <Button data-flow="bl-rp-print" onClick={submit}>
          {t("reprint")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("receipt")}>
          <bdi>{`${ltrRun(rno)} · ${tm(pay.method)}`}</bdi>
        </Shown>
        <Shown label={t("printedLabel")}>
          <bdi>{t("printedTimes", { n: printed, date: dates.dayMonth(pay.at), time: pay.at.slice(11, 16) })}</bdi>
        </Shown>
      </div>
      <Field label={t("why")} required>
        {() => (
          <div data-flow="bl-rp-why">
          <Segmented
            value={why}
            onValueChange={setWhy}
            aria-label={t("why")}
            className="w-full *:flex-1"
            options={[
              { value: "patient" as Why, label: t("whyPatient") },
              { value: "lost" as Why, label: t("whyLost") },
              { value: "insurer" as Why, label: t("whyInsurer") },
            ]}
          />
          </div>
        )}
      </Field>
      <div data-flow="bl-rp-copy" className="flex items-center gap-2">
        <Checkbox id={markId} checked={copyMark} onCheckedChange={(v) => setCopyMark(v === true)} />
        <Label htmlFor={markId} className="font-normal">
          {t("copyMark")}
        </Label>
      </div>
      <Strip tone={copy >= 3 ? "warning" : "info"} icon="info-circle">
        {copy >= 3 ? t("reprintNoteThird", { n: copy }) : t("reprintNote")}
      </Strip>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel a payment */

type CancelWhy = "wrongPatient" | "paidTwice" | "wrongAmount"
const CANCEL_WHY: Record<CancelWhy, { en: string; ar: string }> = {
  wrongPatient: { en: "Entered for the wrong patient", ar: "انسجّلت على مريض غلط" },
  paidTwice: { en: "Paid twice", ar: "دفع مرتين" },
  wrongAmount: { en: "Wrong amount", ar: "مبلغ غلط" },
}

/**
 * Cancel a payment (Invoice page › Payment): the payment, who took it, the reason and details. The payment stays in the
 * log, marked cancelled; the balance changes once the treasurer approves (CR-…).
 */
export function CancelPaymentDialog({ inv, onOpenChange }: Open & { inv: Invoice }) {
  const t = useTranslations("billing.req")
  const tm = useTranslations("billing.method")
  const { b, patient } = useBillText()
  const money = useMoney()
  const dates = useDates()
  const routed = useRoutedText()
  const state = useInvoiceRequests(inv)
  // The latest payment that isn't cancelled or waiting to be.
  const i = [...inv.payments.keys()].reverse().find((k) => !state.cancelledReceipts.has(state.receipts[k]) && !state.cancelWaiting.has(state.receipts[k])) ?? -1
  const pay: Payment | undefined = inv.payments[i]
  const [why, setWhy] = React.useState<CancelWhy | undefined>()
  const [details, setDetails] = React.useState("")
  const [tried, setTried] = React.useState(false)
  if (!pay) return null
  const rno = state.receipts[i]
  const errWhy = !why ? t("errWhy") : undefined
  const submit = () => {
    setTried(true)
    if (errWhy || !why) return
    const reason = details.trim() ? { en: `${CANCEL_WHY[why].en} · ${details.trim()}`, ar: `${CANCEL_WHY[why].ar} · ${details.trim()}` } : CANCEL_WHY[why]
    const r = raiseRequest({
      type: "cancelReceipt",
      source: "billing",
      target: rno,
      targetTotal: pay.amount,
      patient: patient(inv.patient).name,
      amount: pay.amount,
      method: pay.method === "cash" ? "cash" : "mada",
      reason,
      askedBy: askedBy(),
    })
    toast.success(t("cancelSent"), { description: routed(r) })
    onOpenChange(false)
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("cancelTitle")}
      description={<bdi>{`${ltrRun(rno)} · ${money(pay.amount)}`}</bdi>}
      icon="receipt-minus"
      width={W}
      primary={
        <Button data-flow="bl-cx-send" onClick={submit}>
          {t("send")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("payment")}>
          <bdi>{`${money(pay.amount)} · ${tm(pay.method)} · ${dates.dayMonth(pay.at)}`}</bdi>
        </Shown>
        <Shown label={t("takenBy")}>{b(pay.byName)}</Shown>
      </div>
      <Field label={t("reason")} required error={tried ? errWhy : undefined}>
        {() => (
          <div data-flow="bl-cx-reason">
          <Segmented
            value={why ?? ("" as CancelWhy)}
            onValueChange={setWhy}
            aria-label={t("reason")}
            className="w-full *:flex-1"
            options={[
              { value: "wrongPatient" as CancelWhy, label: t("whyWrongPatient") },
              { value: "paidTwice" as CancelWhy, label: t("whyPaidTwice") },
              { value: "wrongAmount" as CancelWhy, label: t("whyWrongAmount") },
            ]}
          />
          </div>
        )}
      </Field>
      <Field label={t("details")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea data-flow="bl-cx-details" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      {tried && errWhy ? (
        <Strip tone="destructive" icon="warning-2">
          {errWhy}
        </Strip>
      ) : (
        <Strip tone="warning" icon="warning-2">
          {isModuleEnabled("treasury") ? t("cancelNote") : t("cancelNoteManager")}
        </Strip>
      )}
    </ResponsiveDialog>
  )
}
