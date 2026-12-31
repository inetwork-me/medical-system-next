"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { ApiError, getBillingInvoice, listBillingInvoices, type ApiInvoice, type ApiInvoiceCounts, type ApiInvoiceFilter, type ApiInvoiceRow } from "@/lib/api"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { patientHref } from "@/modules/patients/href"
import { ExportListDialog } from "./export-live"
import { BillingFrame } from "./frame"
import { NEW_INVOICE_HREF, invoiceHref } from "./href"
import { usePublishListView } from "./list-view"
import { formatMoney, useMoney } from "./money"
import { InitialsAvatar, InvoiceStatusBadge, Latin, ZatcaLine } from "./parts"
import { RecordPaymentLive } from "./payment-live"

const FILTERS: ApiInvoiceFilter[] = ["all", "unpaid", "part", "paid", "refunded"]
const FILTERS_COMPACT: ApiInvoiceFilter[] = ["all", "unpaid", "part"]
const PAGE_WIDE = 8
const PAGE_COMPACT = 6

const named = (o: { name_en: string; name_ar: string }, locale: string) => (locale === "ar" ? o.name_ar || o.name_en : o.name_en || o.name_ar)
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

type View = { rows: ApiInvoiceRow[]; counts: ApiInvoiceCounts | null; total: number; pending: number; month: string; page: number; lastPage: number }
type Phase = "loading" | "ready" | "error"

/**
 * The list from the API: page 1 for a filter and a search (the search waits 250 ms after the last key), then "Show more" appends the next
 * page. A newer request cancels the older one, so a slow answer never overwrites a fresh one.
 */
function useInvoiceList(filter: ApiInvoiceFilter, term: string, perPage: number, refresh: number) {
  const [view, setView] = React.useState<View>({ rows: [], counts: null, total: 0, pending: 0, month: "", page: 0, lastPage: 0 })
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setPhase((p) => (p === "ready" ? p : "loading"))
        listBillingInvoices({ status: filter, q: term, page: 1, per_page: perPage }, c.signal).then(
          (res) => {
            setView({ rows: res.data, counts: res.meta.counts, total: res.meta.total, pending: res.meta.pending_zatca, month: res.meta.month, page: res.meta.page, lastPage: res.meta.last_page })
            setMore(false)
            setMoreFailed(false)
            setPhase("ready")
          },
          () => {
            if (c.signal.aborted) return
            setPhase("error")
          }
        )
      },
      term ? 250 : 0
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [filter, term, perPage, tick, refresh])

  const showMore = () => {
    if (more || view.page >= view.lastPage) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listBillingInvoices({ status: filter, q: term, page: view.page + 1, per_page: perPage }, c.signal).then(
      (res) => {
        setView((v) => ({ ...v, rows: [...v.rows, ...res.data.filter((r) => !v.rows.some((x) => x.id === r.id))], counts: res.meta.counts, total: res.meta.total, pending: res.meta.pending_zatca, page: res.meta.page, lastPage: res.meta.last_page }))
        setMore(false)
      },
      () => {
        if (c.signal.aborted) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  return { view, phase, more, moreFailed, showMore, reload: () => setTick((n) => n + 1) }
}

/** Download all: the rows loaded here as a PDF (D33: the export of the whole filter is the Export button). */
function useListPdf(month: string) {
  const t = useTranslations("billing")
  const ts = useTranslations("billing.status.invoice")
  const locale = useLocale()
  const dates = useDates()
  const ar = locale === "ar"
  return async (rows: ApiInvoiceRow[]) => {
    const name = `Invoices-${month}.pdf`
    const blocks: PdfBlock[] = [
      { kind: "title", text: t("invoices.pdfTitle", { month: dates.g.monthLong(`${month}-01`) }) },
      {
        kind: "table",
        head: [t("invoices.col.invoice"), t("invoices.col.patient"), t("invoices.col.payer"), t("invoices.col.total"), t("invoices.col.patientPays"), t("invoices.col.status")],
        rows: rows.map((x) => [x.no, named(x.patient, locale), named(x.payer, locale), formatMoney(x.total, locale), formatMoney(x.patient_pays, locale), ts(x.status)]),
        weights: [1.2, 1.8, 1.2, 1, 1, 1],
        endAlign: [3, 4],
      },
    ]
    const run = async () => {
      try {
        saveBlob(await pdfDocument(blocks, { dir: ar ? "rtl" : "ltr", title: name }), name)
        toast.success(t("pdf.done"), { description: t("pdf.doneText") })
      } catch {
        toast.error(t("pdf.failed"), { description: t("pdf.failedText"), retry: () => void run() })
      }
    }
    await run()
  }
}

/** The ZATCA line: the stored status. Reporting is not connected, so a waiting invoice says so under it (D49, D119). */
function ZatcaState({ status }: { status: ApiInvoiceRow["zatca_status"] }) {
  const tc = useTranslations("common.availability")
  return (
    <span className="flex flex-col">
      <ZatcaLine status={status} />
      {status === "pending" && <span className="text-xs leading-4 text-muted-foreground">{tc("thirdParty")}</span>}
    </span>
  )
}

function PatientCell({ row }: { row: ApiInvoiceRow }) {
  const locale = useLocale()
  const name = named(row.patient, locale)
  const text = <span className="truncate text-sm text-foreground">{name}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <InitialsAvatar initials={initialsOf(name)} />
      <div className="flex min-w-0 flex-col">
        {isModuleEnabled("patients") && row.patient.id !== null ? (
          <Link href={patientHref(String(row.patient.id))} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {text}
          </Link>
        ) : (
          text
        )}
        <Latin className="truncate text-xs text-muted-foreground">{row.patient.mrn}</Latin>
      </div>
    </div>
  )
}

function RowAction({ row, onCollect }: { row: ApiInvoiceRow; onCollect: (no: string) => void }) {
  const t = useTranslations("billing.invoices")
  if (holdsPermission("billing.payments.create") && (row.status === "unpaid" || row.status === "part"))
    return (
      <Button size="sm" onClick={() => onCollect(row.no)}>
        {t("collect")}
      </Button>
    )
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={invoiceHref(row.no)}>{t("view")}</Link>
    </Button>
  )
}

function useDoctorLine() {
  const tb = useTranslations("billing")
  const locale = useLocale()
  return (row: ApiInvoiceRow) => {
    const clinic = row.clinic ? named(row.clinic, locale) : ""
    const doctor = row.doctor ? named(row.doctor, locale) : clinic || "—"
    const service = row.service.kind === "consult" ? tb("visitOf", { clinic }) : row.service.kind === "item" ? named({ name_en: row.service.name_en ?? "", name_ar: row.service.name_ar ?? "" }, locale) : "—"
    return { doctor, service }
  }
}

function Table({ rows, onCollect }: { rows: ApiInvoiceRow[]; onCollect: (no: string) => void }) {
  const t = useTranslations("billing.invoices")
  const locale = useLocale()
  const money = useMoney()
  const dates = useDates()
  const line = useDoctorLine()
  const th = "h-10 px-1.5 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/inv:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[148px]" />
          <col />
          <col className="w-[22%]" />
          <col className="w-[124px]" />
          <col className="w-[128px]" />
          <col className="w-[140px]" />
          <col className="w-[100px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.invoice")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.doctor")}</th>
            <th className={th}>{t("col.payer")}</th>
            <th className={th}>{t("col.patientPays")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => {
            const v = line(x)
            return (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <Link data-flow="bl-inv-open" href={invoiceHref(x.no)} className="flex flex-col gap-0.5 rounded-sm text-xs outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <Latin className="text-foreground">{x.no}</Latin>
                    <span className="text-muted-foreground">{dates.dayMonth(x.issued_at)}</span>
                  </Link>
                </td>
                <td className={td}>
                  <PatientCell row={x} />
                </td>
                <td className={td}>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm text-foreground">{v.doctor}</span>
                    <span className="truncate text-xs text-muted-foreground">{v.service}</span>
                  </div>
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{named(x.payer, locale)}</td>
                <td className={td}>
                  <div className="flex min-w-0 flex-col gap-0.5 tabular-nums">
                    <span className="truncate text-sm text-foreground">{money(x.patient_pays)}</span>
                    <span className="truncate text-xs text-muted-foreground">{t("ofTotal", { amount: money(x.total) })}</span>
                  </div>
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-[3px]">
                    <InvoiceStatusBadge status={x.status} />
                    <ZatcaState status={x.zatca_status} />
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction row={x} onCollect={onCollect} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Cards({ rows }: { rows: ApiInvoiceRow[] }) {
  const t = useTranslations("billing.invoices")
  const locale = useLocale()
  const money = useMoney()
  const line = useDoctorLine()
  return (
    <ul className="flex flex-col @4xl/inv:hidden">
      {rows.map((x) => {
        const name = named(x.patient, locale)
        return (
          <li key={x.id} className="border-b last:border-b-0">
            <Link
              data-flow="bl-inv-open"
              href={invoiceHref(x.no)}
              aria-label={t("open", { no: x.no })}
              className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <InitialsAvatar initials={initialsOf(name)} className="self-start" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-sm text-foreground">{name}</span>
                <span className="truncate text-xs text-muted-foreground">{t("subDoctor", { no: `⁦${x.no}⁩`, payer: named(x.payer, locale), doctor: line(x).doctor })}</span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <InvoiceStatusBadge status={x.status} />
                  <span className="text-xs text-muted-foreground tabular-nums">{t("patientPays", { amount: money(x.patient_pays) })}</span>
                </span>
              </div>
              <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
                <Icon name="arrow-right-1" size={24} />
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function ListSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  )
}

/**
 * The Invoices list on the real API: this month of the session branch, newest first, 8 rows a step (6 on a phone). Counts, the totals and
 * the ZATCA count come from the server. Collect opens the invoice and the Record payment dialog on it; the list reloads after a payment.
 */
export function InvoicesListLive({ onCollect, onCounts, refresh }: { onCollect: (no: string) => void; onCounts: (c: ApiInvoiceCounts | null) => void; refresh: number }) {
  const t = useTranslations("billing.invoices")
  const tl = useTranslations("billing.invoices.live")
  const tc = useTranslations("common.availability")
  const dates = useDates()
  const compact = useIsMobile()
  const perPage = compact ? PAGE_COMPACT : PAGE_WIDE
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<ApiInvoiceFilter>("all")
  const term = query.trim()
  const { view, phase, more, moreFailed, showMore, reload } = useInvoiceList(filter, term, perPage, refresh)
  const pdf = useListPdf(view.month)
  usePublishListView("invoices", { filter, query: term })

  React.useEffect(() => {
    onCounts(view.counts)
  }, [view.counts, onCounts])
  const c = view.counts
  const month = view.month ? dates.g.monthLong(`${view.month}-01`).replace(/\s*\d{4}$/, "") : ""
  const label = (f: ApiInvoiceFilter) => t(`filter.${f}`, { n: c?.[f] ?? 0 })
  const left = Math.max(0, view.total - view.rows.length)

  return (
    <section aria-labelledby="bill-invoices" className="@container/inv flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/inv:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="bill-invoices" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          {month && (
            <p className="text-xs text-muted-foreground">
              {view.pending ? t("subtitlePending", { month, n: view.pending }) : t("subtitle", { month })} · {tc("thirdParty")}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" disabled={phase !== "ready" || view.rows.length === 0} onClick={() => void pdf(view.rows)}>
          <Icon name="document-download" size={24} />
          {t("downloadAll")}
        </Button>
      </header>

      <div className="flex flex-col gap-2 @4xl/inv:flex-row @4xl/inv:items-center">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/inv:w-75"
        />
        <Segmented size="sm" value={filter} onValueChange={setFilter} aria-label={t("filter.label")} className="hidden @4xl/inv:ms-auto @4xl/inv:flex *:h-6" options={FILTERS.map((f) => ({ value: f, label: label(f) }))} />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/inv:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f) }))}
        />
      </div>

      {phase === "loading" ? (
        <ListSkeleton />
      ) : phase === "error" ? (
        <EmptyState
          icon="receipt-2"
          title={tl("errorTitle")}
          description={tl("errorText")}
          className="py-12"
          actions={
            <Button variant="outline" onClick={reload}>
              {tl("retry")}
            </Button>
          }
        />
      ) : view.rows.length === 0 ? (
        <EmptyState
          icon="receipt-2"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <Table rows={view.rows} onCollect={onCollect} />
          <Cards rows={view.rows} />
          <footer className="hidden items-center gap-3 @4xl/inv:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {moreFailed ? tl("moreFailed") : t("showing", { shown: view.rows.length, total: view.total })}
            </span>
            {left > 0 && (
              <Button variant="outline" size="sm" onClick={showMore} disabled={more}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {left > 0 && (
            <Button variant="outline" size="sm" className="w-full @4xl/inv:hidden" onClick={showMore} disabled={more}>
              {t("showMoreN", { n: left })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Billing > Invoices on the real API: the frame (its Invoices tab count is the server's unpaid count), the list, Export, New invoice and the
 * Record payment dialog. Export needs `billing.invoices.export`; Collect needs `billing.payments.create`; a user without
 * `billing.invoices.view` sees the no-access state. New invoice opens its page for who holds `billing.invoices.create` or `billing.invoices.draft`.
 */
export function InvoicesTabLive() {
  const t = useTranslations("billing.actions")
  const tl = useTranslations("billing.invoices.live")
  const [counts, setCounts] = React.useState<ApiInvoiceCounts | null>(null)
  const [collecting, setCollecting] = React.useState<ApiInvoice | null>(null)
  const [opening, setOpening] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [refresh, setRefresh] = React.useState(0)
  const allowed = holdsPermission("billing.invoices.view")

  const collect = (no: string) => {
    if (opening) return
    setOpening(true)
    getBillingInvoice(no).then(
      (res) => {
        setOpening(false)
        setCollecting(res.data)
      },
      (e: unknown) => {
        setOpening(false)
        toast.error(tl("collectFailed"), { description: e instanceof ApiError && e.status === 404 ? tl("collectGone") : tl("collectFailedText"), retry: () => collect(no) })
      }
    )
  }

  return (
    <BillingFrame
      tab="invoices"
      invoicesCount={counts?.unpaid}
      denied={!allowed}
      actions={
        allowed ? (
          <>
            {holdsPermission("billing.invoices.export") && (
              <Button variant="outline" onClick={() => setExporting(true)}>
                <Icon name="export" size={18} />
                {t("export")}
              </Button>
            )}
            {(holdsPermission("billing.invoices.create") || holdsPermission("billing.invoices.draft")) && (
              <Button data-flow="bl-new-invoice" asChild>
                <Link href={NEW_INVOICE_HREF}>
                  <Icon name="add" size={18} />
                  {t("newInvoice")}
                </Link>
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {allowed && <InvoicesListLive onCollect={collect} onCounts={setCounts} refresh={refresh} />}
      {collecting && (
        <RecordPaymentLive
          inv={collecting}
          onOpenChange={(o) => !o && setCollecting(null)}
          onSaved={() => setRefresh((n) => n + 1)}
        />
      )}
      {exporting && <ExportListDialog what="invoices" onOpenChange={setExporting} />}
    </BillingFrame>
  )
}
