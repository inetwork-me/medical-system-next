"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, enterTreasuryBankTotal, explainTreasuryDifference, type ApiTreasuryRecon, type ApiTreasuryReconReason } from "@/lib/api"
import { isTabEnabled } from "@/lib/modules"
import { useDates } from "@/i18n/dates"
import { useRouter } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { invoiceHref } from "@/modules/billing/href"
import { treasuryCan } from "./frame"
import { clock, halalasOf, riyadhToday, riyals, useLiveText } from "./live-parts"
import { KvRows, Note } from "./parts"
import { openDiff } from "./reconciliation-text"

const WIDTH = "sm:max-w-140"
const REASONS: { value: ApiTreasuryReconReason; key: "declined" | "chargedTwice" | "askBank" }[] = [
  { value: "declined", key: "declined" },
  { value: "charged_twice", key: "chargedTwice" },
  { value: "ask_bank", key: "askBank" },
]
const CHANGED: readonly string[] = ["day_closed", "difference_changed", "already_decided"]

/**
 * One source of the day: typing what the bank says, then what happened with a difference. People without treasury.edit, and everybody once it is
 * explained, read it only. A refused or failed save keeps the dialog and what was typed.
 */
export function ReconciliationDialogLive({ row: r, name, onOpenChange, onSaved }: { row: ApiTreasuryRecon; name: string; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("treasuryChecks.dlg.diff")
  const tr = useTranslations("treasuryChecks.recon")
  const tv = useTranslations("treasuryChecks.recon.live")
  const tt = useTranslations("treasuryChecks.toast")
  const tl = useTranslations("treasury.live")
  const tav = useTranslations("common.availability")
  const { ar, sar, money, signed, named, who } = useLiveText()
  const dates = useDates()
  const router = useRouter()
  const unsettled = r.status === "open" || r.status === "asked_bank"
  const mayType = treasuryCan("edit") && r.source !== "no-machine" && (r.today || unsettled)
  const mayExplain = treasuryCan("edit") && unsettled
  const [typing, setTyping] = React.useState(mayType && !r.bank)
  const [total, setTotal] = React.useState(r.bank ? String(riyals(r.bank.total)) : "")
  const [count, setCount] = React.useState(r.bank ? String(r.bank.count) : "")
  const [what, setWhat] = React.useState<ApiTreasuryReconReason | null>(r.reason)
  const [tried, setTried] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)

  const halalas = halalasOf(total)
  const payments = /^\d{1,6}$/.test(count.trim()) && Number(count) <= 100_000 ? Number(count) : null
  const errs = { total: halalas === null || halalas > 1_000_000_000 ? tv("errTotal") : undefined, count: payments === null ? tv("errCount") : undefined }
  const day = r.today ? "" : dates.dayMonth(r.day)
  const diff = openDiff(r)

  const failed = (e: unknown, title: string, retry: () => void) => {
    setSaving(false)
    if (e instanceof ApiError && CHANGED.includes(e.code)) {
      setRefused(tv(e.code === "already_decided" ? "decided" : "changed"))
      onSaved()
    } else toast.error(title, { description: tl("errorText"), retry })
  }

  const saveFigures = () => {
    setTried(true)
    if (saving || halalas === null || payments === null || errs.total) return
    setRefused(null)
    setSaving(true)
    enterTreasuryBankTotal(r.source, r.day, { total: halalas, count: payments }).then(
      ({ data }) => {
        toast.success(tv("entered"), { description: `${tr("col.difference")} ${data.difference === 0 ? money(0) : signed(riyals(data.difference))}` })
        onOpenChange(false)
        onSaved()
      },
      (e: unknown) => failed(e, tv("enterFailed"), saveFigures)
    )
  }

  const saveReason = () => {
    setTried(true)
    if (saving || !what || r.id === null || r.difference === null) return
    setRefused(null)
    setSaving(true)
    explainTreasuryDifference(r.id, what, r.difference).then(
      ({ data }) => {
        const amount = sar(Math.abs(data.difference))
        const no = r.missing?.invoice_no
        toast.success(tt("diffSaved"), {
          description: what === "ask_bank" ? `${tt("diffAskBank", { amount })} · ${tav("thirdParty")}` : r.treasury && r.machine ? tt("diffSavedText", { desk: named(r.treasury) }) : undefined,
          // The payment itself is cancelled on its invoice, through Requests.
          action: what !== "ask_bank" && no && isTabEnabled("billing", "invoices") ? { label: tv("openInvoice"), onClick: () => router.push(invoiceHref(no)) } : undefined,
        })
        onOpenChange(false)
        onSaved()
      },
      (e: unknown) => failed(e, tv("explainFailed"), saveReason)
    )
  }

  const moment = (iso: string) => (iso.slice(0, 10) === riyadhToday() ? clock(iso) : `${dates.dayMonth(iso)} ${clock(iso)}`)
  const sum = (x: { total: number; count: number }) => t("payments", { amount: sar(x.total), n: x.count })
  const rows: [React.ReactNode, React.ReactNode][] = [[t("system"), sum(r.system)]]
  if (!typing) rows.push([t("bank"), r.bank ? sum(r.bank) : "—"])
  if (!typing && r.missing) {
    const m = r.missing
    rows.push([t("missing"), m.approval_code ? t("missingValue", { amount: sar(m.amount), time: clock(m.paid_at), code: m.approval_code }) : `${sar(m.amount)} · ${clock(m.paid_at)}`])
  }
  const told = REASONS.find((x) => x.value === r.reason)
  if (!typing && told) rows.push([t("what"), [t(told.key), who(r.explained_by), r.explained_at ? moment(r.explained_at) : ""].filter(Boolean).join(" · ")])

  const machine = r.source !== "transfer"
  const error = tried && !what ? t("required") : undefined
  const editing = typing || mayExplain
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="card-pos"
      title={typing ? tv("enterTitle") : t("title")}
      description={<bdi>{[name, day, typing || diff === null ? "" : diff === 0 ? money(0) : signed(riyals(diff))].filter(Boolean).join(" · ")}</bdi>}
      width={WIDTH}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {editing ? t("cancel") : t("close")}
        </Button>
      }
      primary={
        editing ? (
          <Button onClick={typing ? saveFigures : saveReason} loading={saving}>
            {t("save")}
          </Button>
        ) : undefined
      }
    >
      <KvRows boxed rows={rows} />
      {typing ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={machine ? tr("bankTotal") : tr("statementTotal")} required error={tried ? errs.total : undefined}>
            <Input inputMode="decimal" value={total} maxLength={14} onChange={(e) => setTotal(e.target.value)} placeholder={ar ? "0 ر.س" : "SAR 0"} />
          </Field>
          <Field label={machine ? tr("bankCount") : tr("statementCount")} required error={tried ? errs.count : undefined}>
            <Input inputMode="numeric" value={count} maxLength={6} onChange={(e) => setCount(e.target.value)} />
          </Field>
        </div>
      ) : (
        <>
          {mayType && (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={saving}
              onClick={() => {
                setTried(false)
                setRefused(null)
                setTyping(true)
              }}
            >
              {tv("correct")}
            </Button>
          )}
          {mayExplain && (
            <Field label={t("what")} required error={error}>
              {() => (
                <div className="-mx-1 overflow-x-auto px-1">
                  <Segmented
                    value={what ?? ("" as ApiTreasuryReconReason)}
                    onValueChange={setWhat}
                    aria-label={t("what")}
                    className="w-full max-sm:min-w-max *:flex-1"
                    options={REASONS.map((x) => ({ value: x.value, label: t(x.key) }))}
                  />
                </div>
              )}
            </Field>
          )}
          {mayExplain && error && <Note tone="destructive">{t("errorStrip")}</Note>}
        </>
      )}
      {refused && <Note tone="destructive">{refused}</Note>}
    </ResponsiveDialog>
  )
}
