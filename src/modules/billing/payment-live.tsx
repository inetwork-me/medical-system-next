"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, listBillingTerminals, recordBillingPayment, type ApiInvoice, type ApiPayMethod, type ApiTerminal } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useIsMobile } from "@/hooks/use-media-query"
import { amount as amountText, formatMoney, round2, useMoney } from "./money"
import { ltrRun } from "./parts"

const METHODS: ApiPayMethod[] = ["cash", "mada", "card", "applepay", "transfer"]
const METHODS_MOBILE: ApiPayMethod[] = ["cash", "mada", "card", "applepay"]
/** A business account may also pay by cheque; on a phone there is room for four (SAL-07). */
const METHODS_ACCOUNT: ApiPayMethod[] = ["cash", "mada", "card", "applepay", "transfer", "cheque"]
const METHODS_ACCOUNT_MOBILE: ApiPayMethod[] = ["mada", "card", "transfer", "cheque"]
const isCard = (m: ApiPayMethod) => m === "mada" || m === "card" || m === "applepay"

type Problem = "amount" | "overBalance" | "approval"

/**
 * Record payment on the real API: the same dialog as the design. The server checks the amount against the balance and numbers
 * the payment; the receipt SMS is stored as a request only (no SMS service is connected), so the toast never says it was sent.
 * `madaNote` marks mada as a service that is not connected: the amount is keyed on the terminal by hand.
 */
export function RecordPaymentLive({ inv, madaNote = false, onOpenChange, onSaved }: { inv: ApiInvoice; madaNote?: boolean; onOpenChange: (open: boolean) => void; onSaved: (inv: ApiInvoice) => void }) {
  const t = useTranslations("billing.payment")
  const tl = useTranslations("billing.invoice.live")
  const tm = useTranslations("billing")
  const tp = useTranslations("billing.invoice.pay")
  const tc = useTranslations("common.availability")
  const tr = useTranslations("treasury.pay")
  const locale = useLocale()
  const ar = locale === "ar"
  const mobile = useIsMobile()
  const money = useMoney()
  const balance = inv.totals.balance
  const [method, setMethod] = React.useState<ApiPayMethod>("mada")
  const [amount, setAmount] = React.useState(() => amountText(balance).replace(/,/g, ""))
  const [terminals, setTerminals] = React.useState<ApiTerminal[]>([])
  const [terminal, setTerminal] = React.useState("")
  const [approval, setApproval] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<Problem | "closed" | "noShift" | null>(null)
  const smsId = React.useId()
  const mobileNo = inv.patient.mobile
  const card = isCard(method)

  React.useEffect(() => {
    const ctl = new AbortController()
    listBillingTerminals(ctl.signal).then(
      (res) => {
        setTerminals(res.data)
        setTerminal((cur) => cur || res.data[0]?.code || "")
      },
      () => undefined
    )
    return () => ctl.abort()
  }, [])

  const value = Number(amount.replace(/,/g, ""))
  const problem: Problem | null =
    !Number.isFinite(value) || value <= 0 ? "amount" : round2(value) > balance ? "overBalance" : card && approval.trim() !== "" && !/^\d{6}$/.test(approval.trim()) ? "approval" : null
  const shown = serverProblem ?? (tried ? problem : null)
  const errorText = (p: Problem | "closed" | "noShift") => (p === "closed" ? t("error.closed") : p === "noShift" ? tr("noShift") : t(`error.${p}`, { amount: formatMoney(balance, locale) }))

  const save = () => {
    setTried(true)
    if (problem || saving) return
    setServerProblem(null)
    setSaving(true)
    recordBillingPayment(inv.id, {
      amount: round2(value),
      method,
      terminal: card && terminal ? terminal : null,
      approval_code: card && approval.trim() ? approval.trim() : null,
      sms_receipt: false,
    }).then(
      (res) => {
        onSaved(res.data)
        onOpenChange(false)
        const left = res.data.totals.balance
        toast.success(t("toast", { amount: formatMoney(round2(value), locale, { whole: true }), method: tm(`methodIn.${method}`) }), {
          description: left <= 0 ? t("toastFullNoSms", { no: ltrRun(inv.no) }) : t("toastPartNoSms", { balance: formatMoney(left, locale) }),
        })
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && (e.code === "over_balance" || e.code === "invoice_closed")) {
          setServerProblem(e.code === "over_balance" ? "overBalance" : "closed")
          return
        }
        // Treasury is on at the branch and the person has no open shift: a cash payment waits for one, a card or a transfer does not.
        if (e instanceof ApiError && e.code === "no_open_shift") {
          setServerProblem("noShift")
          return
        }
        toast.error(tl("payErrorTitle"), { description: tl("payErrorText"), retry: save })
      }
    )
  }

  const unit = <span className="shrink-0 text-sm text-foreground ltr:-me-1 rtl:-ms-1">{ar ? "ر.س" : "SAR"}</span>
  const options = (inv.payer.account ? (mobile ? METHODS_ACCOUNT_MOBILE : METHODS_ACCOUNT) : mobile ? METHODS_MOBILE : METHODS).map((m) => ({ value: m, label: tm(`method.${m}`) }))
  const rows: [string, string, string][] = [
    inv.payer.account
      ? [ar ? inv.payer.name_ar || inv.payer.name_en : inv.payer.name_en || inv.payer.name_ar, money(inv.totals.net.total), "text-foreground"]
      : [tp("patientPays"), money(inv.totals.net.patient), "text-foreground"],
    [tp("paid"), money(inv.totals.paid), "text-success"],
    [tp("balance"), money(balance), balance > 0 ? "text-destructive" : "text-foreground"],
  ]

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("sub", { no: ltrRun(inv.no), name: ar ? inv.patient.name_ar || inv.patient.name_en : inv.patient.name_en })}</bdi>}
      icon="wallet-money"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="bl-pay-save" onClick={save} disabled={saving}>
          {t("save")}
        </Button>
      }
    >
      <div className="rounded-lg border px-3">
        {rows.map(([k, v, c]) => (
          <div key={k} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
            <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{k}</span>
            <span className={cn("text-sm tabular-nums", c)}>{v}</span>
          </div>
        ))}
      </div>

      <Field label={t("paidBy")} required helper={madaNote && method === "mada" ? tc("thirdParty") : undefined}>
        {(fp) => (
          <div data-flow="bl-pay-method">
            <Segmented {...fp} value={method} onValueChange={(m) => (setMethod(m), setServerProblem((p) => (p === "noShift" ? null : p)))} aria-label={t("paidBy")} className="w-full *:flex-1" options={options} />
          </div>
        )}
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("amount")} required error={shown && shown !== "approval" ? errorText(shown) : undefined}>
          <Input
            data-flow="bl-pay-amount"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setServerProblem(null)
              setAmount(e.target.value.replace(/[^\d.,]/g, ""))
            }}
            startIcon={ar ? undefined : unit}
            end={ar ? unit : undefined}
            className="tabular-nums"
          />
        </Field>
        {card && (
          <Field label={t("terminal")} helper={terminals.length === 0 ? tl("noTerminals") : undefined}>
            {(fp) => (
              <Select value={terminal} onValueChange={setTerminal} disabled={terminals.length === 0}>
                <SelectTrigger {...fp} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {terminals.map((x) => (
                    <SelectItem key={x.code} value={x.code}>
                      {ar ? x.name_ar || x.name_en : x.name_en}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        )}
      </div>

      {card && (
        <Field label={t("approval")} helper={t("approvalHint")} error={shown === "approval" ? errorText("approval") : undefined}>
          <Input inputMode="numeric" maxLength={6} dir="ltr" value={approval} onChange={(e) => setApproval(e.target.value.replace(/\D/g, ""))} className="tabular-nums" />
        </Field>
      )}

      {/* The receipt text message needs an SMS service that is not connected: the choice is kept but switched off. */}
      <Unavailable reason="thirdParty" align="start">
        <div data-flow="bl-pay-sms" className="flex items-center gap-3 rounded-lg border p-3 opacity-70">
          <label htmlFor={smsId} className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium">{t("sms")}</span>
            {mobileNo && (
              <span className="text-xs text-muted-foreground">
                <bdi>{t("smsTo", { phone: ltrRun(mobileNo), owner: ar ? inv.patient.name_ar || inv.patient.name_en : inv.patient.name_en })}</bdi>
              </span>
            )}
          </label>
          <Switch id={smsId} checked={false} disabled />
        </div>
      </Unavailable>
    </ResponsiveDialog>
  )
}
