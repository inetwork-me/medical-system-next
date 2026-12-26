"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, decideBillingRefund, type ApiCreditNote } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useDates } from "@/i18n/dates"
import { useMoney } from "./money"
import { ltrRun } from "./parts"

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
const firstName = (s: string) => (/^(Dr\.|د\.)/.test(s) ? s.split(" ").slice(0, 2).join(" ") : s.split(" ")[0])

/**
 * Approve the refund on the real API: patient, invoice, reason (the requester's note), refund amount, how it goes back, who asked, your
 * note. Reject needs a note. The server holds the rules: only billing.refunds.approve decides, up to the role's refund limit, and nobody decides a refund they asked for.
 * "Back to" names the card only by the ending its payment stored; with none stored the line is left out (D234). Sending to a card machine is not connected, so that line carries the label.
 */
export function ApproveRefundLive({ cn, onOpenChange, onDecided, onStale }: { cn: ApiCreditNote; onOpenChange: (open: boolean) => void; onDecided: (cn: ApiCreditNote) => void; onStale: () => void }) {
  const t = useTranslations("billing.refundApproval")
  const td = useTranslations("billing.creditNote.dialog")
  const tl = useTranslations("billing.creditNote.live")
  const tc = useTranslations("common.availability")
  const ts = useTranslations("treasury.pay")
  const locale = useLocale()
  const dates = useDates()
  const money = useMoney()
  const [note, setNote] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const allowed = holdsPermission("billing.refunds.approve")
  const refund = cn.refund
  const ap = cn.approval
  if (!refund || !ap) return null

  const patientName = named(cn.patient, locale)
  const insurer = named(cn.invoice.payer, locale)
  const asker = ap.asked_by_name ? firstName(ap.asked_by_name) : "—"
  const card = refund.method === "card"
  const to =
    card ? t("backTo.card", { brand: refund.card_brand ?? "card" }) : t(`backTo.${refund.method}`)

  const decide = (approve: boolean) => {
    if (!allowed || saving) return
    if (!approve && !note.trim()) {
      setTried(true)
      return
    }
    setSaving(true)
    decideBillingRefund(cn.no, { decision: approve ? "approve" : "reject", note: note.trim() || null }).then(
      (res) => {
        onDecided(res.data)
        onOpenChange(false)
        if (approve) toast.success(t("approvedToast"), { description: `${tl("approvedRecorded", { amount: money(refund.amount), to })}${card ? ` · ${tc("thirdParty")}` : ""}` })
        else toast.success(t("rejectedToast"), { description: t("rejectedText", { name: asker, g: "male" }) })
      },
      (e: unknown) => {
        setSaving(false)
        if (e instanceof ApiError && e.code === "own_request") {
          toast.warning(tl("ownRequest"))
          return
        }
        if (e instanceof ApiError && e.code === "over_limit") {
          toast.warning(tl("overLimit"))
          return
        }
        if (e instanceof ApiError && e.code === "not_pending") {
          toast.warning(tl("notPending"))
          onOpenChange(false)
          onStale()
          return
        }
        if (e instanceof ApiError && e.code === "note_required") {
          setTried(true)
          return
        }
        // Treasury is on at the branch: cash goes back from the open shift of the cashier who raised the refund, and only what it holds.
        if (e instanceof ApiError && (e.code === "no_open_shift" || e.code === "shift_cash_short")) {
          toast.warning(ts(e.code === "no_open_shift" ? "approveNoShift" : "approveShort", { name: ap.asked_by_name ?? "—" }))
          return
        }
        toast.error(tl("decideErrorTitle"), { description: tl("decideErrorText"), retry: () => decide(approve) })
      }
    )
  }

  const rows: [string, React.ReactNode][] = [
    [
      t(cn.patient.gender === "female" ? "patientF" : "patient"),
      cn.invoice.payer.key === "cash" ? t("selfPay", { name: patientName }) : `${patientName} · ${insurer}`,
    ],
    [t("invoice"), <bdi key="i">{t("invoiceValue", { no: ltrRun(cn.invoice.no), date: dates.dayMonth(cn.invoice.issued_at) })}</bdi>],
    [t("reason"), ap.note || "—"],
    [t("refund"), money(refund.amount)],
    ...(card
      ? refund.card_last4
        ? [[t("backToLabel"), <bdi key="c">{t("cardEnding", { brand: refund.card_brand ?? "card", last4: ltrRun(refund.card_last4) })}</bdi>] as [string, React.ReactNode]]
        : []
      : [[t("backToLabel"), td(`method.${refund.method}`)] as [string, React.ReactNode]]),
    [t("askedBy"), <bdi key="a">{t("askedValue", { name: ap.asked_by_name ?? "—", role: ap.asked_role ?? "—", time: ap.asked_at.slice(11, 16) })}</bdi>],
  ]

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(cn.no), name: patientName })}</bdi>}
      icon="money-send"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => decide(false)} disabled={!allowed || saving}>
          {t("reject")}
        </Button>
      }
      primary={
        <Button onClick={() => decide(true)} disabled={!allowed || saving}>
          {t("approve")}
        </Button>
      }
    >
      <div className="rounded-lg border px-3">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
            <span className="w-[140px] shrink-0 text-xs text-muted-foreground">{k}</span>
            <span className="min-w-0 flex-1 text-sm text-foreground tabular-nums">{v}</span>
          </div>
        ))}
      </div>
      <Field label={t("note")} error={tried && !note.trim() ? t("noteError", { name: asker }) : undefined}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
      </Field>
      <div className="flex flex-col gap-1">
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          <span>{t(`info.${refund.method}`)}</span>
        </p>
        {card && <p className="text-xs text-muted-foreground">{tc("thirdParty")}</p>}
      </div>
      {!allowed && <p className="text-xs text-muted-foreground">{t("onlyFinance")}</p>}
    </ResponsiveDialog>
  )
}
