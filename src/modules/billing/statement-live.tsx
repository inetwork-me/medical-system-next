"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { holdsPermission } from "@/lib/permissions"
import { ApiError, getBillingStatement, recordBillingStatementExport, type ApiStatement, type ApiStatementRow } from "@/lib/api"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { LoadingState, EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { INVOICES_HREF } from "./href"
import { formatMoney } from "./money"
import { ltrRun } from "./parts"
import { StatementView, type Row, type StatementModel } from "./statement"

type Loaded = { state: "loading" } | { state: "ready"; data: ApiStatement } | { state: "missing" } | { state: "denied" } | { state: "error" }

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)

/** The statement from the API: one request per page view; loading, ready, not found (also another branch or tenant), no access or failed. */
function useStatementData(id: number | null) {
  const [data, setData] = React.useState<Loaded>({ state: "loading" })
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getBillingStatement(id, ctl.signal).then(
      (res) => setData({ state: "ready", data: res.data }),
      (e: unknown) => {
        if (ctl.signal.aborted) return
        setData(e instanceof ApiError && e.status === 404 ? { state: "missing" } : e instanceof ApiError && e.status === 403 ? { state: "denied" } : { state: "error" })
      }
    )
    return () => ctl.abort()
  }, [id, tick])
  return {
    data: id === null ? ({ state: "missing" } as Loaded) : data,
    retry: () => {
      setData({ state: "loading" })
      setTick((n) => n + 1)
    },
  }
}

/** Billing · Patient statement on the real API: the sample page's screen, drawn from the server's rows, balances and totals. */
export function StatementPageLive() {
  const t = useTranslations("billing.statement")
  const tl = useTranslations("billing.statement.live")
  const tb = useTranslations("billing")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.billing")
  const tz = useTranslations("billing.status.zatca")
  const tc = useTranslations("billing.status.claim")
  const tm = useTranslations("billing.method")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const ar = locale === "ar"
  const fmt = useDates()
  const raw = useSearchParams().get("id") ?? ""
  const id = /^\d+$/.test(raw) ? Number(raw) : null
  const { data, retry } = useStatementData(id)
  const allowed = holdsPermission("billing.invoices.view")
  const crumbs = [
    { label: tn("billing"), href: "/billing" },
    { label: tt("invoices"), href: INVOICES_HREF },
  ]

  if (!allowed || data.state === "denied") {
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={INVOICES_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={tl("noAccessTitle")} description={tl("noAccessText")} className="py-16" />
          </div>
        </PageContainer>
      </>
    )
  }
  if (data.state === "loading") {
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={INVOICES_HREF} />
        <PageContainer>
          <LoadingState title={tl("loading")} className="py-16" />
        </PageContainer>
      </>
    )
  }
  if (data.state === "missing") return <StatementView model={null} />
  if (data.state === "error") {
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={INVOICES_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="receipt-2" title={tl("errorTitle")} description={tl("errorText")} className="py-16" actions={<Button onClick={retry}>{tl("retry")}</Button>} />
          </div>
        </PageContainer>
      </>
    )
  }

  const s = data.data
  const name = named(s.patient, locale)
  const word = (r: ApiStatementRow) => {
    if (r.what === "insurer_share" && r.insurer) return t("insurerShare", { insurer: named(r.insurer, locale), pct: ltrRun(`${100 - r.insurer.pct}%`) })
    if (r.what === "payment") return t("patientPayment")
    if (r.what === "refund") return t("refund")
    if (r.what === "discount") return t("discount")
    return [ar ? r.service_ar || r.service_en : r.service_en || r.service_ar, ar ? r.doctor_ar || r.doctor_en : r.doctor_en || r.doctor_ar].filter(Boolean).join(" · ")
  }
  const detail = (r: ApiStatementRow) => {
    if (r.what === "invoice") return r.detail.zatca_status ? tz(r.detail.zatca_status) : ""
    if (r.what === "insurer_share") return r.detail.claimed ? (r.detail.claim_status ? tc(r.detail.claim_status) : "—") : t("notClaimed")
    if (r.what === "discount") return t("approvedBy")
    if (r.what === "payment" && r.detail.cancelled) return t("cancelled")
    if (r.what === "payment") return `${r.detail.method ? tm(r.detail.method) : "—"} · ${r.detail.by_name ?? "—"}`
    return t("refundSub")
  }
  const rows: Row[] = s.rows.map((r, i) => ({
    key: `${r.invoice_no}-${r.what}-${r.doc ?? i}-${i}`,
    at: r.at,
    doc: r.doc ?? "—",
    noDoc: r.what === "payment" && r.doc === null,
    link: r.link ? `/billing/invoices/invoice?${new URLSearchParams({ no: r.link })}` : undefined,
    kind: r.kind,
    what: word(r),
    charged: r.charged || undefined,
    credited: r.credited || undefined,
    balance: r.balance,
    detail: detail(r),
    cancelled: r.detail.cancelled,
    hint: r.what === "invoice" && r.detail.zatca_status && r.detail.zatca_status !== "reported" && r.detail.zatca_status !== "cleared" ? ta("thirdParty") : undefined,
  }))
  const k = s.kpis

  const pdf = async () => {
    const file = `Statement-${s.patient.mrn}.pdf`
    const loc = ar ? "ar" : "en"
    const city = ar ? s.center.city_ar : s.center.city_en
    const blocks: PdfBlock[] = [
      { kind: "brand", title: named(s.center, locale), subtitle: tb("invoice.seller", { vat: s.center.vat_no || "—", cr: s.center.cr || "—", city: city ?? "—" }) },
      { kind: "title", text: `${t("title")} · ${name} · ${s.patient.mrn}` },
      {
        kind: "table",
        head: [t("col.date"), t("col.document"), t("col.charged"), t("col.credited"), t("col.balance"), t("col.type")],
        rows: rows.map((r) => [fmt.doc(r.at), r.noDoc ? `${ta("notAvailable")} · ${r.what}` : `${r.doc} · ${r.what}`, r.charged ? formatMoney(r.charged, loc) : "—", r.credited ? formatMoney(r.credited, loc) : "—", formatMoney(r.balance, loc), t(`kind.${r.kind}`)]),
        weights: [1, 2.4, 1, 1, 1, 0.8],
        endAlign: [2, 3, 4],
      },
    ]
    try {
      // The download is logged first: patient data leaves the system only with an audit entry.
      await recordBillingStatementExport(s.patient.id)
      saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: file }), file)
      toast.success(tb("pdf.done"), { description: tb("pdf.doneText") })
    } catch {
      toast.error(tb("pdf.failed"), { description: tb("pdf.failedText"), retry: () => void pdf() })
    }
  }

  const model: StatementModel = {
    name,
    mrn: s.patient.mrn,
    hasMobile: s.patient.has_mobile,
    since: s.since ?? undefined,
    today: new Date().toISOString(),
    rows,
    totalRows: s.meta.total_rows,
    billed: k.billed.total,
    invoices: k.billed.count,
    paid: k.paid.total,
    payments: k.paid.count,
    methods: k.paid.methods.map((m) => tm(m)),
    insurer: k.insurer.total,
    insurerName: k.insurer.insurer ? named(k.insurer.insurer, locale) : undefined,
    cover: k.insurer.insurer && k.insurer.cover_pct != null ? t("cover", { pct: ltrRun(`${k.insurer.cover_pct}%`) }) : undefined,
    balance: k.balance.total,
    openCount: k.balance.open,
    firstOpenNo: k.balance.first_open_no ?? undefined,
    onPdf: pdf,
  }
  return <StatementView model={model} />
}
