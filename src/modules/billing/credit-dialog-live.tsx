"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useRouter } from "@/i18n/navigation"
import { ApiError, getBillingRefundLimit, issueBillingCreditNote, type ApiCreditReason, type ApiInvoice, type ApiRefundLimit, type ApiRefundMethod } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Note, Rows } from "./credit-note"
import { cardBrandOf, creditedPositions, previewCredit, refundMethodsFor } from "./credit-preview"
import { creditNoteHref } from "./href"
import { formatMoney, useMoney } from "./money"
import { ltrRun } from "./parts"

const REASONS: ApiCreditReason[] = ["testsNotDone", "notGiven", "billedTwice", "wrongPrice", "other"]
const pctRun = (n: number) => ltrRun(`${n}%`)
const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

/**
 * Credit note · 1 then 2, on the real API (opened from the Invoice page). 1 · pick the lines (already credited lines are locked), the
 * reason, and see the credit, the insurer's part and the patient's part. 2 · the new share, what was paid, what goes back, and how. A
 * refund above the approval limit is issued now and waits for the lowest role that covers it. The rows are a preview from the invoice; the server
 * works out the real amounts and numbers the credit note. The card refund stores the method only: the card machine is not connected.
 */
export function CreditNoteDialogLive({ inv, onOpenChange, onStale }: { inv: ApiInvoice; onOpenChange: (open: boolean) => void; onStale: () => void }) {
  const t = useTranslations("billing.creditNote.dialog")
  const tr = useTranslations("billing.creditNote")
  const tl = useTranslations("billing.creditNote.live")
  const tm = useTranslations("billing")
  const tc = useTranslations("common.availability")
  const th = useTranslations("billing.creditNote.history.how")
  const ts = useTranslations("treasury.pay")
  const locale = useLocale()
  const money = useMoney()
  const router = useRouter()
  const [step, setStep] = React.useState<1 | 2>(1)
  const [lines, setLines] = React.useState<number[]>([])
  const [reason, setReason] = React.useState<ApiCreditReason | "">("")
  const [tried, setTried] = React.useState(false)
  const [method, setMethod] = React.useState<ApiRefundMethod | undefined>()
  const [forApprover, setForApprover] = React.useState("")
  const [limit, setLimit] = React.useState<ApiRefundLimit | null>(null)
  const [saving, setSaving] = React.useState(false)
  const receiptId = React.useId()

  React.useEffect(() => {
    const ctl = new AbortController()
    getBillingRefundLimit(ctl.signal).then(
      (res) => setLimit(res.data),
      () => undefined
    )
    return () => ctl.abort()
  }, [])

  const done = creditedPositions(inv)
  const a = previewCredit(inv, lines)
  const insured = inv.payer.key !== "cash"
  const payer = named(inv.payer, locale)
  const methods = refundMethodsFor(inv)
  const how = method && methods.includes(method) ? method : methods[0]
  const overLimit = limit !== null && limit.limit !== null && a.refund > 0 && a.refund > limit.limit
  const errors = { lines: lines.length === 0, reason: !reason }
  const invalid = errors.lines || errors.reason
  const sex = inv.patient.gender === "female" ? "f" : "m"
  const patientName = named(inv.patient, locale)
  const brand = cardBrandOf(inv)
  const taken = inv.payments.filter((p) => !p.cancelled)
  const lastPay = taken[taken.length - 1]
  const paidByCard = taken.length > 0 && taken.every((p) => p.method !== "cash" && p.method !== "transfer")
  const own = limit?.limit ?? null
  const limitText = own !== null ? formatMoney(own, locale, { whole: true }) : ""
  const approvers = limit?.approvers ?? []
  // Over the limit: the lowest role that covers this refund. Under it: the first role above the person's own limit.
  const approver = approvers.find((x) => x.limit === null || (overLimit ? a.refund <= x.limit : x.limit > (own ?? 0)))
  const approverName = approver?.name ?? null
  // Nobody found: the finance manager, or an admin when the finance manager's own limit is lower than this refund.
  const approverRole = approver?.role ?? (approvers.some((x) => x.role === "finance") ? "admin" : "finance")

  const toggle = (p: number, on: boolean) => setLines((cur) => (on ? [...new Set([...cur, p])].sort((x, y) => x - y) : cur.filter((x) => x !== p)))
  const next = () => {
    setTried(true)
    if (!invalid) setStep(2)
  }

  const issue = () => {
    if (!reason || saving) return
    setSaving(true)
    issueBillingCreditNote(inv.id, {
      lines,
      reason,
      refund_method: a.refund > 0 ? how : null,
      // The refund receipt is not built yet (D49): nothing prints, so none is recorded.
      receipt: false,
      note: overLimit && forApprover.trim() ? forApprover.trim() : null,
    }).then(
      (res) => {
        const cn = res.data
        onOpenChange(false)
        router.push(creditNoteHref(cn.no))
        if (cn.status === "approval") {
          toast.success(t("approvalToast"), { description: cn.approval?.approver_name ? tl("approvalToastNamed", { name: cn.approval.approver_name }) : tl("approvalToastAnon", { role: cn.approval?.approver_role ?? "finance" }) })
        } else if (cn.refund) {
          toast.success(tl("issuedToast"), { description: `${tl("issuedRefundText", { no: ltrRun(cn.no), amount: money(cn.refund.amount), how: th(cn.refund.method) })}${cn.refund.method === "card" ? ` · ${tc("thirdParty")}` : ""}` })
        } else {
          toast.success(tl("issuedToast"), { description: tl("issuedText", { no: ltrRun(cn.no) }) })
        }
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.code === "line_credited") {
          toast.warning(tl("lineTaken"))
          onOpenChange(false)
          onStale()
          return
        }
        if (e instanceof ApiError && e.code === "nothing_to_credit") {
          toast.warning(tl("nothingToCredit"))
          setStep(1)
          return
        }
        if (e instanceof ApiError && e.code === "card_not_paid") {
          toast.warning(tl("cardNotPaid"))
          setStep(2)
          return
        }
        // Treasury is on at the branch: cash goes back from the person's open shift, and only what it holds.
        if (e instanceof ApiError && (e.code === "no_open_shift" || e.code === "shift_cash_short")) {
          toast.warning(ts(e.code === "no_open_shift" ? "refundNoShift" : "refundShort"))
          return
        }
        toast.error(tl("issueErrorTitle"), { description: tl("issueErrorText"), retry: issue })
      }
    )
  }

  const insurerLabel = a.pctSplit ? tr("sum.insurerPct", { insurer: payer, pct: pctRun(100 - inv.copay.pct) }) : tr("sum.insurer", { insurer: payer })
  const patientLabel = a.pctSplit ? tr("sum.patientPct", { pct: pctRun(inv.copay.pct) }) : tr("sum.patient")

  if (step === 1)
    return (
      <ResponsiveDialog
        open
        onOpenChange={onOpenChange}
        title={t("title1")}
        description={<bdi>{t("sub1", { no: ltrRun(inv.no) })}</bdi>}
        icon="receipt-minus"
        width="sm:max-w-140"
        secondary={
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
        }
        primary={<Button onClick={next}>{t("next")}</Button>}
      >
        {tried && invalid && (
          <Note tone="destructive" icon="warning-2">
            {t("alert")}
          </Note>
        )}
        <Note tone="info" icon="info-circle">
          {t("info")}
        </Note>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="sr-only">{t("lines")}</legend>
          <div className={cn("rounded-lg border px-3", tried && errors.lines && "border-destructive")}>
            {inv.lines.map((l) => {
              const locked = done.has(l.position)
              const on = lines.includes(l.position)
              const id = `cn-line-${l.position}`
              const by = inv.credits.find((c) => c.lines?.includes(l.position))?.cn_no
              return (
                <div key={l.position} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
                  <Checkbox id={id} checked={locked || on} disabled={locked} onCheckedChange={(v) => toggle(l.position, v === true)} aria-invalid={tried && errors.lines ? true : undefined} />
                  <label htmlFor={id} className={cn("min-w-0 flex-1 text-sm", locked ? "text-muted-foreground" : "cursor-pointer text-foreground")}>
                    {named({ name_en: l.item_en, name_ar: l.item_ar }, locale)}
                    {locked && by && (
                      <span className="ms-2 text-xs text-muted-foreground">
                        <bdi>{t("lineCredited", { cn: ltrRun(by) })}</bdi>
                      </span>
                    )}
                  </label>
                  <span className={cn("shrink-0 text-sm tabular-nums", on && !locked ? "text-foreground" : "text-muted-foreground")}>{money(l.total)}</span>
                </div>
              )
            })}
          </div>
          {tried && errors.lines && <p className="text-xs text-destructive">{t("linesError")}</p>}
        </fieldset>
        <Field label={t("reason")} required error={tried && errors.reason ? t("reasonError") : undefined}>
          {(fp) => (
            <Select value={reason} onValueChange={(v) => setReason(v as ApiCreditReason)}>
              <SelectTrigger {...fp} className="w-full">
                <SelectValue placeholder={t("reasonPick")} />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {tr(`reason.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Rows
          rows={[
            [t("creditVat"), money(a.total)],
            ...(insured ? ([[insurerLabel, money(a.insurer)]] as [string, string][]) : []),
            [patientLabel, money(a.patient)],
          ]}
        />
      </ResponsiveDialog>
    )

  const refund = a.refund > 0
  const methodHow = lastPay ? tm(`methodIn.${lastPay.method}`) : tm("methodIn.cash")
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={refund ? t("title2") : t("title2None")}
      description={refund ? <bdi>{t("sub2", { amount: money(a.refund), name: patientName.split(" ")[0] })}</bdi> : t("sub2None")}
      icon="money-send"
      width="sm:max-w-140"
      secondary={
        overLimit ? (
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => setStep(1)}>
            {t("back")}
          </Button>
        )
      }
      primary={
        <Button onClick={issue} disabled={saving}>
          {overLimit ? t("approval") : t("issue")}
        </Button>
      }
    >
      <Rows
        rows={[
          [t("newShare"), money(a.after.patient)],
          [t("paid"), money(a.paid)],
          refund ? [t("toRefund"), money(a.refund), "success"] : [t("owes"), money(a.owes), a.owes > 0 ? "destructive" : undefined],
        ]}
      />
      {refund ? (
        <>
          <Field label={t("refundBy")} required>
            {(fp) => (
              <Segmented
                {...fp}
                value={how}
                onValueChange={setMethod}
                aria-label={t("refundBy")}
                className="w-full *:flex-1"
                options={methods.map((m) => ({ value: m, label: m === "card" ? t("method.cardTo", { brand: brand ?? "card" }) : t(`method.${m}`) }))}
              />
            )}
          </Field>
          {how === "card" && <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>}
          {overLimit ? (
            <>
              <Note tone="warning" icon="warning-2">
                {approverName
                  ? tl("overLimitNamed", { over: own === 0 ? "none" : "some", limit: limitText, name: approverName, role: approverRole })
                  : tl("overLimitAnon", { over: own === 0 ? "none" : "some", limit: limitText, role: approverRole })}
              </Note>
              <Field label={approverName ? t("noteFor", { name: approverName.split(" ")[0] }) : tl("noteForApprover", { role: approverRole })}>
                <Textarea value={forApprover} onChange={(e) => setForApprover(e.target.value)} rows={3} maxLength={500} />
              </Field>
            </>
          ) : (
            <>
              <Note tone="info" icon="info-circle">
                {tl(paidByCard ? "noteCard" : "noteCash", { sex, how: methodHow, limited: own !== null ? "yes" : "no", limit: limitText, role: approverRole })}
              </Note>
              {paidByCard && <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>}
              <Unavailable reason="notAvailable" align="start">
                <label htmlFor={receiptId} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Checkbox id={receiptId} checked={false} disabled />
                  {t("receipt")}
                </label>
              </Unavailable>
            </>
          )}
        </>
      ) : (
        <Note tone="info" icon="info-circle">
          {t("noteNone", { sex, owes: money(a.owes) })}
        </Note>
      )}
      {insured && a.insurer > 0 && (
        <div className="flex flex-col gap-1">
          <Note tone="success" icon="tick-circle">
            <bdi>
              {inv.claim
                ? t("nphies", { insurer: payer, amount: money(a.insurer), claim: ltrRun(inv.claim.no) })
                : t("nphiesNoClaim", { insurer: payer, amount: money(a.insurer) })}
            </bdi>
          </Note>
          <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>
        </div>
      )}
    </ResponsiveDialog>
  )
}
