"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { routeRequest, useLimits, type Limit } from "@/lib/approval-limits"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { round2 } from "@/modules/billing/money"
import { person, TREASURER } from "@/modules/treasury/data"
import { raiseRequest, useCopies, useRequestsFor } from "@/modules/treasury/checks-store"
import { BRANCH_CODE, HOME_BRANCH, type Customer } from "./data"
import { holdCart, setCartDiscount, useSeq } from "./store"
import { Note, useSalesText } from "./parts"

/*
 * v12.1 · requests raised at the Sales counter (Figma file 5 · Sales · Overlays): Ask for a discount, Reprint receipt,
 * Cancel a receipt. Each goes through Treasury's raiseRequest, which routes it by the branch's approval limits (with
 * Treasury hidden, the treasurer's part goes to the branch manager). The cashier is the one asking ("noura" stands in
 * for the signed-in cashier, as in the design).
 */

type Open = { onOpenChange: (open: boolean) => void }
const W = "sm:max-w-140"
const ASKER = "noura"
const L = "⁦"
const P = "⁩"

/** Read-only value in a muted box (To pay, Approver, Receipt, Printed…). */
function Shown({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="flex min-h-9 items-center rounded-md bg-muted px-3 py-2 text-sm text-foreground">
        <bdi className="truncate">{children}</bdi>
      </span>
    </div>
  )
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

function useActions({ onCancel, primary, label, flow }: { onCancel: () => void; primary: () => void; label: string; flow?: string }) {
  const t = useTranslations("sales.actions")
  return {
    secondary: (
      <Button variant="outline" onClick={onCancel}>
        {t("cancel")}
      </Button>
    ),
    primary: (
      <Button data-flow={flow} onClick={primary}>
        {label}
      </Button>
    ),
  }
}

const pctOf = (l: Limit) => (l.kind === "pct" ? l.value : 0)
const parseMoney = (s: string) => {
  const n = Number(s.replace(/[^\d.]/g, ""))
  return Number.isFinite(n) ? n : NaN
}

/* ------------------------------------------------------------------ Ask for a discount */

type DiscountKind = "10" | "15" | "amount"

/**
 * Ask for a discount (Counter › Discount): To pay · Approver, 10% · 15% · Amount, the discount amount, Reason. Within the
 * cashier's 5% it comes off the sale at once; over it, it goes to Treasury › Requests (or the branch / finance manager)
 * and the cart waits on Hold. Toast "Discount request sent · DR-2612-023 · the cart is on hold".
 */
export function DiscountDialog({ onOpenChange, toPay, items, customer }: Open & { toPay: number; items: number; customer?: Customer }) {
  const t = useTranslations("sales.dialog.discount")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const { money, b, ar } = useSalesText()
  const limits = useLimits().discount
  // The receipt this sale will get when it's paid ("R-OLY-118421"), so Treasury can find it.
  const receiptNo = `R-${BRANCH_CODE[HOME_BRANCH]}-${useSeq().receipt}`
  const own = pctOf(limits.cashier)
  const [kind, setKind] = React.useState<DiscountKind>("10")
  const [amountText, setAmountText] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const amount = kind === "amount" ? round2(parseMoney(amountText)) : round2((toPay * Number(kind)) / 100)
  const pct = kind === "amount" ? (toPay > 0 ? Math.round((amount / toPay) * 1000) / 10 : 0) : Number(kind)
  const treasury = isModuleEnabled("treasury")
  const valid = amount > 0 && amount <= toPay
  const route = valid ? routeRequest("discount", pct, { treasury }) : "treasurer"
  const errAmount = !valid ? t("errAmount", { max: money(toPay) }) : undefined
  const errReason = route !== "cashier" && !reason.trim() ? t("errReason") : undefined
  const pctText = (n: number) => (ar ? `${L}${n}%${P}` : `${n}%`)
  const approver =
    route === "cashier"
      ? t("approverYou", { pct: own })
      : route === "treasurer"
        ? t("approverTreasurer", { name: b(person(TREASURER).name), pct: pctOf(limits.treasurer) })
        : route === "branchManager"
          ? t("approverManager", { pct: pctOf(limits.branchManager) })
          : t("approverFinance")
  const note = route === "cashier" ? t("within", { pct: own }) : route === "treasurer" ? t("overTreasurer", { pct: own }) : route === "branchManager" ? t("overManager", { pct: own }) : t("overFinance", { pct: own })
  const send = () => {
    setTried(true)
    if (errAmount || errReason) return
    const text = reason.trim()
    const r = raiseRequest({
      type: "discount",
      source: "sales",
      target: receiptNo,
      targetTotal: toPay,
      patient: customer?.name ?? { en: "Walk-in", ar: "مراجع" },
      pct: kind === "amount" ? undefined : pct,
      fixed: kind === "amount" ? amount : undefined,
      amount: -amount,
      reason: { en: text || "—", ar: text || "—" },
      askedBy: ASKER,
    })
    if (r.to === "cashier") {
      setCartDiscount({ amount, pct })
      toast.success(tt("discountApplied"), { description: tt("discountAppliedText", { amount: money(amount) }) })
    } else {
      holdCart({ amount, pct, requestId: r.id })
      toast.success(tt("discountSent"), {
        description: r.to === "treasurer" ? tt("discountSentText", { id: r.id }) : r.to === "branchManager" ? tt("discountSentManager", { id: r.id }) : tt("discountSentFinance", { id: r.id }),
      })
    }
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: route === "cashier" ? ta("applyDiscount") : ta("sendRequest"), flow: "sl-dc-send" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="receipt-discount" title={t("title")} description={t("sub", { name: customer ? b(customer.name) : t("walkIn") })} width={W} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("toPay")}>{t("toPayValue", { amount: money(toPay), n: items })}</Shown>
        <Shown label={t("approver")}>{approver}</Shown>
      </div>
      <Field label={t("discount")} required>
        {() => (
          <div data-flow="sl-dc-kind">
          <Segmented
            value={kind}
            onValueChange={(v) => (setKind(v), v === "amount" && !amountText && setAmountText(String(round2(toPay * 0.1))))}
            aria-label={t("discount")}
            className="w-full *:flex-1"
            options={[
              { value: "10", label: pctText(10) },
              { value: "15", label: pctText(15) },
              { value: "amount", label: t("amountOpt") },
            ]}
          />
          </div>
        )}
      </Field>
      <Field label={t("amount")} error={tried ? errAmount : undefined}>
        {kind === "amount" ? (
          <Input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} startIcon={<span className="text-xs text-muted-foreground">{ar ? "ر.س" : "SAR"}</span>} />
        ) : (
          <Input readOnly value={money(amount)} className="bg-muted" />
        )}
      </Field>
      <Field label={t("reason")} required={route !== "cashier"} error={tried ? errReason : undefined}>
        <Textarea data-flow="sl-dc-reason" rows={2} placeholder={t("reasonPh")} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {tried && (errAmount || errReason) ? <Note tone="destructive">{t("errFix")}</Note> : <Note>{note}</Note>}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Reprint receipt */

type Why = "customer" | "lost" | "insurer"
const WHY: Why[] = ["customer", "lost", "insurer"]

/**
 * Reprint receipt (Order page · ⋯ Order actions): Receipt · Printed, Why (Customer asked · Lost · Insurer asked), Print
 * COPY on it. Every reprint is logged; copies within the cashier's limit print at once ("Copy 2 printed"), a later one
 * waits for the treasurer (or the branch manager with Treasury hidden).
 */
export function ReprintDialog({ onOpenChange, orderId, receipt, customer, how, printedAt }: Open & { orderId: string; receipt: string; customer: string; how: string; printedAt: string }) {
  const t = useTranslations("sales.dialog.reprint")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const copies = useCopies(receipt)
  const printed = 1 + copies
  const next = printed + 1
  const [why, setWhy] = React.useState<Why | undefined>()
  const [mark, setMark] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const treasury = isModuleEnabled("treasury")
  const route = routeRequest("reprint", next, { treasury })
  const errWhy = !why ? t("errWhy") : undefined
  const who = route === "treasurer" ? t("treasurer") : route === "branchManager" ? t("manager") : t("finance")
  const go = () => {
    setTried(true)
    if (errWhy || !why) return
    const r = raiseRequest({ type: "reprint", source: "sales", target: receipt, patient: { en: customer, ar: customer }, reason: { en: t(why), ar: t(why) }, askedBy: ASKER, copy: next })
    if (r.to === "cashier") toast.success(tt("copyPrinted", { n: next }), { description: treasury ? tt("copyPrintedText") : tt("copyPrintedNoTreasury") })
    else toast.success(tt("copyAsked", { n: next }), { description: r.to === "treasurer" ? tt("copyAskedText", { id: r.id }) : tt("copyAskedManager", { id: r.id }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: go, label: route === "cashier" ? ta("reprintGo") : ta("reprintAsk"), flow: "sl-rp-go" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="printer" title={t("title")} description={<bdi>{t("sub", { id: orderId, name: customer })}</bdi>} width={W} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("receipt")}>{t("receiptValue", { id: receipt, how })}</Shown>
        <Shown label={t("printed")}>{t("printedValue", { n: printed, when: printedAt })}</Shown>
      </div>
      <Field label={t("why")} required error={tried ? errWhy : undefined}>
        {() => (
          <div data-flow="sl-rp-why">
            <Segmented value={why ?? ("" as Why)} onValueChange={setWhy} aria-label={t("why")} className="w-full *:flex-1" options={WHY.map((w) => ({ value: w, label: t(w) }))} />
          </div>
        )}
      </Field>
      <CheckRow checked={mark} onChange={setMark}>
        {t("copyMark")}
      </CheckRow>
      {tried && errWhy ? (
        <Note tone="destructive">{t("errFix")}</Note>
      ) : route !== "cashier" ? (
        <Note tone="warning">{t("noteThis", { n: next, who })}</Note>
      ) : (
        <Note>{treasury ? t("note") : t("noteManager")}</Note>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel a receipt */

type CancelWhy = "wrongCustomer" | "paidTwice" | "wrongItems"
const CANCEL_WHY: CancelWhy[] = ["wrongCustomer", "paidTwice", "wrongItems"]

/**
 * Cancel a receipt (Return sale › "Entered by mistake?"): Sale · Cashier, Reason (Wrong customer · Paid twice · Wrong
 * items), Details. The receipt stays in the log marked cancelled; stock comes back once the treasurer (or branch manager)
 * approves. Toast "Cancellation request sent · CR-2612-010 · waiting in Treasury".
 */
export function CancelReceiptDialog({
  onOpenChange,
  receipt,
  amount,
  method,
  time,
  cashier,
  customer,
}: Open & { receipt: string; amount: number; method: "cash" | "mada"; time: string; cashier: string; customer: { en: string; ar: string } }) {
  const t = useTranslations("sales.dialog.cancelReceipt")
  const tt = useTranslations("sales.toast")
  const ta = useTranslations("sales.actions")
  const { money } = useSalesText()
  const existing = useRequestsFor(receipt).find((r) => r.type === "cancelReceipt" && (r.status === "waiting" || r.status === "forwarded"))
  const [why, setWhy] = React.useState<CancelWhy | undefined>()
  const [details, setDetails] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const treasury = isModuleEnabled("treasury")
  const errReason = !why ? t("errReason") : undefined
  const send = () => {
    setTried(true)
    if (errReason || !why || existing) return
    const d = details.trim()
    const reason = { en: d ? `${t(why)} · ${d}` : t(why), ar: d ? `${t(why)} · ${d}` : t(why) }
    const r = raiseRequest({ type: "cancelReceipt", source: "sales", target: receipt, targetTotal: amount, patient: customer, amount, method, reason, askedBy: ASKER })
    toast.success(tt("cancelSent"), { description: r.to === "treasurer" ? tt("cancelSentText", { id: r.id }) : tt("cancelSentManager", { id: r.id }) })
    onOpenChange(false)
  }
  const a = useActions({ onCancel: () => onOpenChange(false), primary: send, label: ta("sendRequest"), flow: "sl-cr-send" })
  return (
    <ResponsiveDialog open onOpenChange={onOpenChange} icon="receipt-minus" title={t("title")} description={<bdi>{t("sub", { id: receipt, amount: money(amount) })}</bdi>} width={W} {...a}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("sale")}>{t("saleValue", { amount: money(amount), how: method === "cash" ? t("cash") : t("card"), time })}</Shown>
        <Shown label={t("cashier")}>{cashier}</Shown>
      </div>
      <Field label={t("reason")} required error={tried ? errReason : undefined}>
        {() => (
          <div data-flow="sl-cr-why">
            <Segmented value={why ?? ("" as CancelWhy)} onValueChange={setWhy} aria-label={t("reason")} className="w-full *:flex-1" options={CANCEL_WHY.map((w) => ({ value: w, label: t(w) }))} />
          </div>
        )}
      </Field>
      <Field label={t("details")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea data-flow="sl-cr-details" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      {existing ? (
        <Note tone="warning">{t("already", { id: existing.id })}</Note>
      ) : tried && errReason ? (
        <Note tone="destructive">{t("errFix")}</Note>
      ) : (
        <Note tone="warning" icon="warning-2">
          {treasury ? t("note") : t("noteManager")}
        </Note>
      )}
    </ResponsiveDialog>
  )
}
