"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, askTreasuryRequest, type ApiInvoice, type ApiInvoicePayment, type ApiInvoiceRequestLimit, type ApiInvoiceRequestType, type ApiTreasuryCancelReason, type ApiTreasuryReprintReason, type ApiTreasuryRequestAsked, type ApiTreasuryRequestInput } from "@/lib/api"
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
import { useSaveKey } from "@/modules/treasury/live-parts"
import { round2, useMoney } from "./money"
import { ltrRun } from "./parts"

/* The three requests of the invoice page on the real API (TRY-03): a discount, a copy of a receipt, a cancelled payment. The server decides who allows it. */

type Asked = (asked: ApiTreasuryRequestAsked) => void
type Open = { inv: ApiInvoice; onOpenChange: (open: boolean) => void; onAsked: Asked; /** The invoice moved on the server: read it again. */ onStale: () => void }
const W = "sm:max-w-140"
const CARD = ["mada", "card", "applepay"]
const pctRun = (n: number) => ltrRun(`${round2(n)}%`)
const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

/** Does this limit cover it (a percent, or a copy number)? A cancelled receipt is yes or no: null or 0. */
const covers = (limit: number | null, weight: number) => limit === null || weight <= limit
const approverOf = (l: ApiInvoiceRequestLimit, weight: number) => l.approvers.find((a) => covers(a.limit, weight))

/** The payment a request can still be made for, the last one first. */
export const lastPayment = (inv: ApiInvoice, free: (p: ApiInvoicePayment) => boolean = () => true) => inv.payments.findLast((p) => !p.cancelled && free(p))
export const waitsFor = (inv: ApiInvoice, type: ApiInvoiceRequestType, paymentId?: number) => inv.requests.find((r) => r.type === type && r.status === "waiting" && (paymentId === undefined || r.payment_id === paymentId))

/** The toast's second line, by who decides it. */
function useRoutedText() {
  const t = useTranslations("billing.req")
  const tl = useTranslations("billing.req.live")
  return ({ request: r }: ApiTreasuryRequestAsked) => {
    const id = ltrRun(r.no)
    if (r.status !== "waiting") return t("toNobody", { id })
    if (r.waits_for === "branch_manager") return t("toManager", { id })
    if (r.waits_for === "finance") return t("toFinance", { id })
    return r.waits_for === "admin" ? tl("toAdmin", { id }) : t("toTreasury", { id })
  }
}

/** These leave nothing to send: the dialog closes with the reason and the invoice is read again. */
const CLOSES: readonly string[] = ["already_waiting", "nothing_left", "unknown_payment", "payment_cancelled", "payment_refunded"]

/** Sends the request: one key per dialog, so a repeated press never asks twice. A refusal stays in the dialog as words. */
function useAsk({ inv, onOpenChange, onStale }: Pick<Open, "inv" | "onOpenChange" | "onStale">) {
  const t = useTranslations("billing.req.live")
  const money = useMoney()
  const saveKey = useSaveKey()
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const words = (e: unknown, amount: number): string | null => {
    if (!(e instanceof ApiError)) return null
    switch (e.code) {
      case "already_waiting":
        return t("alreadyWaiting")
      case "nothing_left":
        return t("nothingLeft")
      case "over_balance":
        return t("overLeft")
      case "unknown_payment":
        return t("unknownPayment")
      case "payment_cancelled":
        return t("paymentCancelled")
      case "payment_refunded":
        return t("paymentRefunded")
      case "shift_closed":
        return t("shiftClosed")
      case "shift_cash_short":
        return t("shiftShort", { amount: money(amount) })
      default:
        return null
    }
  }
  const send = (body: ApiTreasuryRequestInput, amount: number, onSaved: Asked) => {
    if (saving) return
    setSaving(true)
    setRefused(null)
    askTreasuryRequest(inv.id, { ...body, save_key: saveKey(JSON.stringify(body)) }).then(
      ({ data }) => {
        onOpenChange(false)
        onSaved(data)
      },
      (e: unknown) => {
        setSaving(false)
        const known = words(e, amount)
        if (!known) return toast.error(t("failed"), { description: t("failedText"), retry: () => send(body, amount, onSaved) })
        if (e instanceof ApiError && CLOSES.includes(e.code)) {
          toast.warning(known)
          onOpenChange(false)
          onStale()
          return
        }
        setRefused(known)
        if (e instanceof ApiError && e.code === "over_balance") onStale()
      }
    )
  }
  return { saving, refused, send }
}

/* ------------------------------------------------------------------ shared bits */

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
      role={tone === "destructive" ? "alert" : undefined}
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

/** Ask for a discount: a percent of what the patient pays or an amount, and a reason. The approver is worked out from the branch's approval limits. */
export function AskDiscountLive({ inv, limit, onOpenChange, onAsked, onStale }: Open & { limit: ApiInvoiceRequestLimit }) {
  const t = useTranslations("billing.req")
  const tl = useTranslations("billing.req.live")
  const locale = useLocale()
  const money = useMoney()
  const routed = useRoutedText()
  const { saving, refused, send } = useAsk({ inv, onOpenChange, onStale })
  const [kind, setKind] = React.useState<DiscKind>("10")
  const [amountText, setAmountText] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const base = inv.payer.account ? inv.totals.net.total : inv.totals.net.patient
  const left = inv.totals.balance
  const pct = kind === "amount" ? undefined : Number(kind)
  const typed = amountText.replace(/,/g, "").trim()
  const amount = pct !== undefined ? round2((base * pct) / 100) : /^\d+(\.\d{1,2})?$/.test(typed) ? Number(typed) : 0
  const weight = pct ?? (base > 0 ? round2((amount / base) * 100) : 100)
  const alone = covers(limit.limit, weight)
  const found = approverOf(limit, weight)

  const approver = () => {
    if (alone) return limit.limit === null ? tl("approverSelf") : t("approverNone", { pct: pctRun(limit.limit) })
    if (!found) return tl("approverRoleAny", { role: "admin" })
    if (found.role === "branch_manager" || found.role === "finance")
      return found.limit === null ? tl("approverRoleAny", { role: found.role }) : tl("approverRoleUpTo", { role: found.role, pct: pctRun(found.limit) })
    return found.limit === null ? tl("approverAny", { name: found.name }) : tl("approverUpTo", { name: found.name, pct: pctRun(found.limit) })
  }
  const errAmount = !(amount > 0) ? t("errAmount") : amount > left ? t("errOver", { amount: money(left) }) : undefined
  const errReason = !reason.trim() ? t("errReason") : undefined
  const submit = () => {
    setTried(true)
    if (errAmount || errReason) return
    send({ type: "discount", ...(pct !== undefined ? { percent: pct } : { amount: Math.round(amount * 100) }), reason: reason.trim() }, amount, (asked) => {
      toast.success(asked.request.status === "waiting" ? t("discountSent") : t("discountApplied"), { description: routed(asked) })
      onAsked(asked)
    })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("discountTitle")}
      description={<bdi>{t("sub", { no: ltrRun(inv.no), name: named(inv.patient, locale) })}</bdi>}
      icon="receipt-discount"
      width={W}
      primary={
        <Button onClick={submit} loading={saving}>
          {t("send")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {t("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("patientPays")}>
          <bdi>{money(base)}</bdi>
        </Shown>
        <Shown label={t("approver")}>
          <bdi>{approver()}</bdi>
        </Shown>
      </div>
      <Field label={t("discount")} required>
        {() => (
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
        )}
      </Field>
      <Field label={t("discountAmount")} required error={tried ? errAmount : undefined}>
        <Input
          inputMode="decimal"
          value={kind === "amount" ? amountText : amount.toFixed(2)}
          readOnly={kind !== "amount"}
          onChange={(e) => setAmountText(e.target.value)}
          startIcon={<span className="text-xs text-muted-foreground">{locale === "ar" ? "ر.س" : "SAR"}</span>}
        />
      </Field>
      <Field label={t("reason")} required error={tried ? errReason : undefined}>
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPh")} />
      </Field>
      {refused || (tried && (errAmount || errReason)) ? (
        <Strip tone="destructive" icon="warning-2">
          {refused ?? errAmount ?? errReason}
        </Strip>
      ) : (
        <Strip icon="info-circle">{alone ? tl("discountNoteNow") : t("discountNote")}</Strip>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Reprint receipt */

/** Reprint the receipt of the last payment. Within the person's limit it prints at once; above it, it waits, and prints once after the approval. */
export function ReprintLive({ inv, limit, onOpenChange, onAsked, onStale, onPrint }: Open & { limit: ApiInvoiceRequestLimit; onPrint: (print: { paymentId: number; copy: number; mark: boolean }) => void }) {
  const t = useTranslations("billing.req")
  const tl = useTranslations("billing.req.live")
  const tm = useTranslations("billing.method")
  const money = useMoney()
  const dates = useDates()
  const routed = useRoutedText()
  const { saving, refused, send } = useAsk({ inv, onOpenChange, onStale })
  const [why, setWhy] = React.useState<ApiTreasuryReprintReason>("patient")
  const [mark, setMark] = React.useState(true)
  const markId = React.useId()
  const pay = lastPayment(inv)
  if (!pay) return null
  const ready = inv.requests.find((r) => r.type === "reprint" && r.payment_id === pay.id && r.status === "approved" && !r.printed)
  const printed = pay.copies + 1
  const copy = ready?.copy_no ?? printed + 1
  const alone = covers(limit.limit, copy)
  const next = limit.limit === null ? null : Math.floor(limit.limit) + 1
  const submit = () =>
    send({ type: "reprint", payment_id: pay.id, reason: why }, pay.amount, (asked) => {
      if (asked.copy !== null) {
        toast.success(t("printed", { n: asked.copy }), { description: t("printedSub") })
        onPrint({ paymentId: pay.id, copy: asked.copy, mark })
      } else toast.success(t("copyAsked", { n: copy }), { description: routed(asked) })
      onAsked(asked)
    })
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("reprintTitle")}
      description={<bdi>{`${ltrRun(pay.receipt_no)} · ${money(pay.amount)}`}</bdi>}
      icon="printer"
      width={W}
      primary={
        <Button onClick={submit} loading={saving}>
          {t("reprint")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {t("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("receipt")}>
          <bdi>{`${ltrRun(pay.receipt_no)} · ${tm(pay.method)}`}</bdi>
        </Shown>
        <Shown label={t("printedLabel")}>
          <bdi>{t("printedTimes", { n: printed, date: dates.dayMonth(pay.paid_at), time: pay.paid_at.slice(11, 16) })}</bdi>
        </Shown>
      </div>
      <Field label={t("why")} required>
        {() => (
          <Segmented
            value={why}
            onValueChange={setWhy}
            aria-label={t("why")}
            className="w-full *:flex-1"
            options={[
              { value: "patient" as ApiTreasuryReprintReason, label: t("whyPatient") },
              { value: "lost" as ApiTreasuryReprintReason, label: t("whyLost") },
              { value: "insurer" as ApiTreasuryReprintReason, label: t("whyInsurer") },
            ]}
          />
        )}
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox id={markId} checked={mark} onCheckedChange={(v) => setMark(v === true)} />
        <Label htmlFor={markId} className="font-normal">
          {t("copyMark")}
        </Label>
      </div>
      {refused ? (
        <Strip tone="destructive" icon="warning-2">
          {refused}
        </Strip>
      ) : ready ? (
        <Strip icon="info-circle">{tl("reprintNoteReady", { n: copy })}</Strip>
      ) : !alone ? (
        <Strip tone="warning" icon="info-circle">
          {tl("reprintNoteOver", { n: copy, role: approverOf(limit, copy)?.role ?? "admin" })}
        </Strip>
      ) : (
        <Strip icon="info-circle">{next === null ? tl("reprintNoteFree") : tl("reprintNote", { n: next, role: approverOf(limit, next)?.role ?? "admin" })}</Strip>
      )}
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ Cancel a payment */

/** Cancel the last payment that is not cancelled or waiting to be. A cash payment asks if the cash was given back; then it leaves the drawer (D301). */
export function CancelPaymentLive({ inv, limit, onOpenChange, onAsked, onStale }: Open & { limit: ApiInvoiceRequestLimit }) {
  const t = useTranslations("billing.req")
  const tl = useTranslations("billing.req.live")
  const tm = useTranslations("billing.method")
  const ta = useTranslations("common.availability")
  const money = useMoney()
  const dates = useDates()
  const routed = useRoutedText()
  const { saving, refused, send } = useAsk({ inv, onOpenChange, onStale })
  const [why, setWhy] = React.useState<ApiTreasuryCancelReason | "">("")
  const [details, setDetails] = React.useState("")
  const [back, setBack] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const backId = React.useId()
  const pay = lastPayment(inv, (p) => !waitsFor(inv, "cancel_receipt", p.id))
  if (!pay) return null
  const cash = pay.method === "cash"
  // Who took the payment never cancels it alone, whatever their limit.
  const alone = !pay.taken_by_me && covers(limit.limit, 1)
  const errWhy = !why ? t("errWhy") : undefined
  const submit = () => {
    setTried(true)
    if (!why) return
    send({ type: "cancel_receipt", payment_id: pay.id, reason: why, details: details.trim() || null, ...(cash ? { cash_returned: back } : {}) }, pay.amount, (asked) => {
      toast.success(asked.request.status === "waiting" ? t("cancelSent") : tl("cancelDone"), { description: routed(asked) })
      onAsked(asked)
    })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("cancelTitle")}
      description={<bdi>{`${ltrRun(pay.receipt_no)} · ${money(pay.amount)}`}</bdi>}
      icon="receipt-minus"
      width={W}
      primary={
        <Button onClick={submit} loading={saving}>
          {t("send")}
        </Button>
      }
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {t("cancel")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Shown label={t("payment")}>
          <bdi>{`${money(pay.amount)} · ${tm(pay.method)} · ${dates.dayMonth(pay.paid_at)}`}</bdi>
        </Shown>
        <Shown label={t("takenBy")}>
          <bdi>{pay.by_name ?? "—"}</bdi>
        </Shown>
      </div>
      <Field label={t("reason")} required error={tried ? errWhy : undefined}>
        {() => (
          <Segmented
            value={why as ApiTreasuryCancelReason}
            onValueChange={(v) => setWhy(v)}
            aria-label={t("reason")}
            className="w-full *:flex-1"
            options={[
              { value: "wrong_patient" as ApiTreasuryCancelReason, label: t("whyWrongPatient") },
              { value: "paid_twice" as ApiTreasuryCancelReason, label: t("whyPaidTwice") },
              { value: "wrong_amount" as ApiTreasuryCancelReason, label: t("whyWrongAmount") },
            ]}
          />
        )}
      </Field>
      <Field label={t("details")} labelEnd={<span className="text-xs text-muted-foreground">{t("optional")}</span>}>
        <Textarea rows={2} value={details} maxLength={500} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      {cash && (
        <div className="flex items-start gap-2">
          <Checkbox id={backId} checked={back} onCheckedChange={(v) => setBack(v === true)} className="mt-0.5" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <Label htmlFor={backId} className="font-normal">
              {tl("cashBack")}
            </Label>
            <span className="text-xs text-muted-foreground">{tl("cashBackNote", { amount: money(pay.amount) })}</span>
          </div>
        </div>
      )}
      {refused || (tried && errWhy) ? (
        <Strip tone="destructive" icon="warning-2">
          {refused ?? errWhy}
        </Strip>
      ) : (
        <Strip tone="warning" icon="warning-2">
          {alone ? tl("cancelNoteNow") : tl("cancelNote", { role: approverOf(limit, 1)?.role ?? "admin" })}
          {CARD.includes(pay.method) && (
            <span className="block">
              {tl("cancelNoteCard", { amount: money(pay.amount), method: pay.method })} · {ta("thirdParty")}
            </span>
          )}
        </Strip>
      )}
    </ResponsiveDialog>
  )
}
