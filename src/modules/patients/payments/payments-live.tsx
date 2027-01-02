"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { listPayments, type ApiPaymentChip, type ApiPaymentPeriod, type ApiPaymentRow, type ApiPaymentsPage, type ApiPaymentStatus } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { patientsTabsFor } from "@/modules/patients/tabs-rules"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { patientHref } from "@/modules/patients/href"
import { pickName } from "../profile/file-source"
import { ReceiptLive } from "../profile/payments-live"
import { Kpis } from "../reports/parts"
import { useSar } from "./overlays"

/**
 * Patients > Payments on the real session (PAT-13): GET /api/payments gives the four cards, the chip counts and one server page of 8 rows in
 * one request. The cards follow the period; the chip counts and the pager follow the search as well. A search waits 250 ms after the last key.
 * The receipt is the patient file's receipt dialog (PAT-06). A receipt carries its invoice's number until receipts have their own series (D167).
 */

const PAGE = 8
const CHIPS: ApiPaymentChip[] = ["all", "paid", "pending", "refunded", "insurance"]
const PERIODS: ApiPaymentPeriod[] = ["month", "week", "today"]
const TONE: Record<ApiPaymentStatus, StatusTone> = { paid: "success", pending: "warning", refunded: "neutral", partial: "info" }

type Phase = "loading" | "ready" | "error"
type Query = { chip: ApiPaymentChip; period: ApiPaymentPeriod; term: string; page: number }

/** The page for a query; the last good answer stays on screen while a newer one loads, and a newer request cancels the older one. */
function usePayments(q: Query) {
  const [view, setView] = React.useState<ApiPaymentsPage | null>(null)
  const [extra, setExtra] = React.useState<ApiPaymentRow[]>([])
  const [phase, setPhase] = React.useState<Phase>("loading")
  const [busy, setBusy] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setBusy(true)
        listPayments({ status: q.chip, period: q.period, q: q.term, page: q.page, per_page: PAGE }, c.signal).then(
          (res) => {
            setView(res)
            setExtra([])
            setMoreFailed(false)
            setPhase("ready")
            setBusy(false)
          },
          () => {
            if (c.signal.aborted) return
            setPhase("error")
            setBusy(false)
          },
        )
      },
      q.term ? 250 : 0,
    )
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [q.chip, q.period, q.term, q.page, tick])

  /** Narrow screens: "Load more" appends the next page after the ones shown. */
  const more = () => {
    if (!view || busy) return
    const next = view.meta.page + 1 + Math.floor(extra.length / PAGE)
    if (next > view.meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setBusy(true)
    setMoreFailed(false)
    listPayments({ status: q.chip, period: q.period, q: q.term, page: next, per_page: PAGE }, c.signal).then(
      (res) => {
        setExtra((e) => [...e, ...res.data.filter((r) => !view.data.some((x) => x.id === r.id) && !e.some((x) => x.id === r.id))])
        setView((v) => (v ? { ...v, meta: { ...v.meta, kpis: res.meta.kpis, counts: res.meta.counts, total: res.meta.total, last_page: res.meta.last_page } } : v))
        setBusy(false)
      },
      () => {
        if (c.signal.aborted) return
        setBusy(false)
        setMoreFailed(true)
      },
    )
  }

  return { view, extra, phase, busy, moreFailed, more, reload: () => setTick((n) => n + 1) }
}

/** The page for a session that holds billing.invoices.view; any other session sees the no-access state and sends no request. */
export function PaymentsLive() {
  const tl = useTranslations("patients.page.payments.live")
  if (!patientsTabsFor(holdsPermission).includes("payments")) {
    return <EmptyState icon="receipt-2" title={tl("noAccess")} className="rounded-xl border bg-card py-12" />
  }
  return <PaymentsBody />
}

function PaymentsBody() {
  const t = useTranslations("patients.pay")
  const tl = useTranslations("patients.page.payments.live")
  const tm = useTranslations("billing.method")
  const format = useFormatter()
  const locale = useLocale()
  const dates = useDates()
  const sar = useSar()
  const [term, setTerm] = React.useState("")
  const [chip, setChip] = React.useState<ApiPaymentChip>("all")
  const [period, setPeriod] = React.useState<ApiPaymentPeriod>("month")
  const [page, setPage] = React.useState(1)
  const [receipt, setReceipt] = React.useState<ApiPaymentRow | null>(null)
  const { view, extra, phase, busy, moreFailed, more, reload } = usePayments({ chip, period, term: term.trim(), page })
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const tr = useTranslations("common.report")
  const tp = useTranslations("common.pagination")
  const na = useTranslations("common.availability")("notAvailable")

  const time = (iso: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false, numberingSystem: "latn", timeZone: "Asia/Riyadh" }).format(new Date(iso))
  const when = (iso: string) => `${dates.dayMonth(iso)} · ${time(iso)}`
  const method = (x: ApiPaymentRow) => (x.method ? tm(x.method) : x.insurance ? t("chips.insurance") : "—")
  const service = (x: ApiPaymentRow) => pickName(locale, x.service_en ?? "", x.service_ar ?? "") || "—"
  const patientName = (x: ApiPaymentRow) => pickName(locale, x.patient.name_en, x.patient.name_ar)
  const n = (v: number) => format.number(v, "integer")

  const kpis = view?.meta.kpis
  const collectedLabel = period === "month" ? t("kpi.collected") : t(`kpi.collected_${period}`)
  const changeChip = (c: ApiPaymentChip) => {
    setChip(c)
    setPage(1)
  }

  const receiptBtn = (x: ApiPaymentRow) => (
    <Button variant="ghost" size="icon-sm" aria-label={t("viewReceipt", { no: x.no })} disabled={x.patient.id === null} onClick={() => setReceipt(x)}>
      <Icon name="receipt-2" size={20} />
    </Button>
  )
  // The receipt here is read from the patient's file; a walk-in customer of the pharmacy has none.
  const receiptLink = (x: ApiPaymentRow) => (
    <button type="button" disabled={x.patient.id === null} onClick={() => setReceipt(x)} className="cursor-pointer font-medium text-primary hover:underline disabled:cursor-default disabled:text-foreground disabled:no-underline">
      <bdi dir="ltr">{x.no}</bdi>
    </button>
  )

  const cols = "7.5rem 8.5rem minmax(0,1.2fr) minmax(0,1fr) 6.25rem 6.875rem 6.875rem 2.25rem"
  const rows = view?.data ?? []
  const meta = view?.meta
  const from = meta && meta.total > 0 ? (meta.page - 1) * meta.per_page + 1 : 0

  return (
    <>
      {phase === "ready" && kpis ? (
        <Kpis
          items={[
            { icon: "wallet-money", label: collectedLabel, value: sar(kpis.collected), delta: na, tone: "neutral" },
            { icon: "clock", tile: "warning", label: t("kpi.outstanding"), value: sar(kpis.outstanding), delta: n(kpis.outstanding_count), tone: "warning", caption: t("kpi.outstandingCap") },
            { icon: "refresh", tile: "info", label: t("kpi.refunds"), value: sar(kpis.refunds), delta: n(kpis.refunds_count), tone: "neutral", caption: t("kpi.refundsCap") },
            { icon: "shield-tick", label: t("kpi.claims"), value: na, delta: na, tone: "neutral", caption: t("kpi.claimsCap") },
          ]}
        />
      ) : phase === "loading" ? (
        <div role="status" aria-busy="true" aria-label={tl("loading")} className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-30 w-full rounded-xl" />
          ))}
        </div>
      ) : null}

      <section className="@container/rpt flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 lg:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2">
          <Input
            type="search"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value)
              setPage(1)
            }}
            placeholder={t("search")}
            aria-label={t("search")}
            startIcon={<Icon name="search-normal-1" size={16} />}
            className="lg:w-70"
            maxLength={100}
          />
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <FilterChip key={c} className={c === "insurance" ? "hidden lg:inline-flex" : undefined} selected={chip === c} count={meta ? n(meta.counts[c]) : undefined} onClick={() => changeChip(c)}>
                {t(`chips.${c}`)}
              </FilterChip>
            ))}
          </div>
          <span className="hidden flex-1 lg:block" />
          <Select
            value={period}
            onValueChange={(v) => {
              setPeriod(v as ApiPaymentPeriod)
              setPage(1)
            }}
          >
            <SelectTrigger className="hidden w-38 lg:flex" aria-label={t("periodLabel")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {PERIODS.map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`period.${p}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {phase === "loading" ? (
          <div role="status" aria-busy="true" aria-label={tl("loading")} className="flex flex-col gap-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : phase === "error" ? (
          <EmptyState
            icon="receipt-2"
            title={tl("loadFailed")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={reload}>
                {tryAgain}
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState icon="search-normal-1" title={tr("noRows")} description={tr("noRowsText")} />
        ) : (
          <div aria-busy={busy} className={busy ? "opacity-70 transition-opacity" : undefined}>
            <div className="hidden flex-col gap-4 @min-[50rem]/rpt:flex">
              <div className="overflow-hidden rounded-lg border" role="table">
                <div role="row" className="grid h-10 items-center gap-4 border-b bg-muted px-4 text-xs font-medium text-muted-foreground" style={{ gridTemplateColumns: cols }}>
                  {(["date", "receipt", "patient", "service", "method", "amount", "status"] as const).map((k) => (
                    <span key={k} role="columnheader">
                      {t(`col.${k}`)}
                    </span>
                  ))}
                  <span role="columnheader" className="sr-only">
                    {t("col.receipt")}
                  </span>
                </div>
                {rows.map((x) => (
                  <div key={x.id} role="row" className="grid min-h-14 items-center gap-4 border-b px-4 py-2 text-sm last:border-0" style={{ gridTemplateColumns: cols }}>
                    <div role="cell" className="min-w-0 tabular-nums">
                      {when(x.issued_at)}
                    </div>
                    <div role="cell" className="min-w-0">
                      {receiptLink(x)}
                    </div>
                    <div role="cell" className="min-w-0">
                      {x.patient.id === null ? (
                        <span className="truncate font-medium">{patientName(x)}</span>
                      ) : (
                        <Link href={patientHref(String(x.patient.id))} className="truncate font-medium hover:underline">
                          {patientName(x)}
                        </Link>
                      )}
                    </div>
                    <div role="cell" className="min-w-0 truncate">
                      {service(x)}
                    </div>
                    <div role="cell" className="min-w-0">
                      {method(x)}
                    </div>
                    <div role="cell" className="min-w-0 font-medium tabular-nums">
                      {sar(x.total)}
                    </div>
                    <div role="cell" className="min-w-0">
                      <StatusBadge tone={TONE[x.status]}>{t(`status.${x.status}`)}</StatusBadge>
                    </div>
                    <div role="cell" className="min-w-0">
                      {receiptBtn(x)}
                    </div>
                  </div>
                ))}
              </div>
              {meta && meta.last_page > 1 && (
                <Pagination
                  page={meta.page}
                  pageCount={meta.last_page}
                  onPage={setPage}
                  info={tp("showing", { from: n(from), to: n(from + rows.length - 1), total: n(meta.total) })}
                />
              )}
            </div>
            <div className="flex flex-col gap-3 @min-[50rem]/rpt:hidden">
              <ul>
                {[...rows, ...extra].map((x) => (
                  <li key={x.id} className="border-b py-3 first:pt-0 last:border-0">
                    <button type="button" disabled={x.patient.id === null} onClick={() => setReceipt(x)} className="flex w-full cursor-pointer items-start gap-3 text-start">
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium">{patientName(x)}</span>
                        <span className="text-xs text-muted-foreground">
                          {service(x)} · {method(x)}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          <bdi dir="ltr">{x.no}</bdi> · {when(x.issued_at)}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className="text-sm font-medium tabular-nums">{sar(x.total)}</span>
                        <StatusBadge tone={TONE[x.status]}>{t(`status.${x.status}`)}</StatusBadge>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {meta && meta.page + Math.floor(extra.length / PAGE) < meta.last_page && (
                <Button variant="outline" className="h-10" loading={busy} onClick={more}>
                  {tr("loadMore")}
                </Button>
              )}
              {moreFailed && (
                <p role="alert" className="text-center text-xs text-muted-foreground">
                  {tl("loadFailed")}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {receipt && receipt.patient.id !== null && <ReceiptLive patientId={String(receipt.patient.id)} invoiceNo={receipt.no} onClose={() => setReceipt(null)} />}
    </>
  )
}
