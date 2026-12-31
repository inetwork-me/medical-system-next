"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import type { ApiWorklistFilter, ApiWorklistOrder } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { patientHref } from "@/modules/patients/href"
import { CollectLive } from "./collect-live"
import { LabFrame } from "./frame"
import { NEW_ORDER_HREF, orderHref } from "./href"
import { LabChip, LabStatusBadge, Latin, PriorityChip } from "./parts"
import { useLabText } from "./text"
import { minutesSince, riyadhTime, riyadhToday, useHolds, useWorklist, useWorklistActions, type WorklistSource } from "./worklist-source"

/** First page: 8 rows on desktop (table), 6 cards on tablet / mobile. The table shows from a 896px container (as the design). */
const PAGE_WIDE = 8
const PAGE_COMPACT = 6
const WIDE_FROM = 896
const FILTERS: ApiWorklistFilter[] = ["all", "collect", "lab", "validate", "ready"]
/** The compact filter keeps the three the design shows. */
const FILTERS_COMPACT: ApiWorklistFilter[] = ["all", "collect", "validate"]

/** True from the container width the table needs; null until the first measure. */
function useWide(ref: React.RefObject<HTMLElement | null>) {
  const [wide, setWide] = React.useState<boolean | null>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setWide(el.getBoundingClientRect().width >= WIDE_FROM)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return wide
}

/**
 * Lab · Worklist (module home) on the real API: 4 KPIs (Orders today, To collect, In lab, Critical values) from one summary call,
 * then "Today's orders": search, status filter, the orders table (wide) or cards (compact), "Showing n of N" and Show more, all
 * from the server. Row actions follow the status and what the user may do: Collect / Recollect open Collect sample; Enter
 * results, Review and View open the order. The page asks again every 20 seconds while it is visible.
 */
export function WorklistLive() {
  const t = useTranslations("labs.worklist")
  const tav = useTranslations("common.availability")
  const dates = useDates()
  const canOrder = useHolds("lab.orders.create")
  const actions = useWorklistActions()
  const [collecting, setCollecting] = React.useState<ApiWorklistOrder | null>(null)
  const [filter, setFilter] = React.useState<ApiWorklistFilter>("all")
  const [query, setQuery] = React.useState("")
  const sectionRef = React.useRef<HTMLElement | null>(null)
  const wide = useWide(sectionRef)
  const src = useWorklist(filter, query, wide === null ? null : wide ? PAGE_WIDE : PAGE_COMPACT)
  const s = src.summary

  const exportList = async () => {
    const file = await actions.exportXlsx()
    if (file) toast.success(t("exported"), { description: t("exportedText", { file }) })
    else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
  }

  const day = s?.date ?? riyadhToday()
  const pct = s?.orders.change_pct ?? null
  const critical = s?.critical

  return (
    <LabFrame
      counts={s ? { worklist: s.counts.all, samples: s.counts.collect, results: s.counts.validate } : undefined}
      actions={
        <>
          {actions.canExport && (
            <Button variant="outline" onClick={() => void exportList()}>
              <Icon name="export" size={24} />
              {t("export")}
            </Button>
          )}
          {canOrder && (
            <Button asChild>
              <Link href={NEW_ORDER_HREF}>
                <Icon name="add" size={24} />
                {t("newOrder")}
              </Link>
            </Button>
          )}
        </>
      }
    >
      {src.summaryFailed && !s && (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <Icon name="danger" size={18} />
          {t("summaryFailed")}
          <Button variant="outline" size="sm" onClick={src.reload}>
            {t("retry")}
          </Button>
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {!s ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-37 w-full rounded-xl" />)
        ) : (
          <>
            <StatCard
              icon="glass"
              tile="accent"
              label={t("kpi.orders")}
              value={s.orders.count}
              delta={pct === null ? undefined : `${pct > 0 ? "+" : ""}${pct}%`}
              deltaTone="info"
              caption={pct === null ? undefined : t("kpi.vsLast", { day: dates.weekdayShort(day) })}
              className="max-md:p-4"
            />
            <StatCard
              icon="drop"
              tile="warning"
              label={t("kpi.collect")}
              value={s.counts.collect}
              delta={s.collect.stat ? t("kpi.stat", { n: s.collect.stat }) : undefined}
              deltaTone="warning"
              caption={s.collect.longest_wait_min !== null ? t("kpi.longest", { n: s.collect.longest_wait_min }) : undefined}
              className="max-md:p-4"
            />
            <StatCard
              icon="timer-1"
              tile="info"
              label={t("kpi.inLab")}
              value={s.counts.lab}
              delta={s.in_lab.avg_min !== null ? t("kpi.avg", { n: s.in_lab.avg_min }) : undefined}
              deltaTone="info"
              caption={s.in_lab.avg_min !== null ? t("kpi.avgCaption") : undefined}
              className="max-md:p-4"
            />
            <StatCard
              icon="danger"
              tile="destructive"
              label={t("kpi.critical")}
              value={critical ? critical.count : <span className="text-base font-medium text-muted-foreground">{tav("notAvailable")}</span>}
              delta={critical ? (critical.count ? t("kpi.notCalled") : t("kpi.allCalled")) : undefined}
              deltaTone={critical?.count ? "destructive" : "success"}
              caption={critical?.count && critical.call_by ? <bdi>{t("kpi.callBy", { time: riyadhTime(critical.call_by) })}</bdi> : undefined}
              className="max-md:p-4"
            />
          </>
        )}
      </div>

      <section ref={sectionRef} aria-labelledby="lab-today" className="@container/wl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/wl:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="lab-today" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("subtitle", { date: `${dates.weekdayShort(day)} ${dates.dayMonth(day)}` })}</p>
          </div>
          {actions.canPrint && (
            <UnavailableTip>
              <Button variant="outline" size="sm" disabled>
                <Icon name="printer" size={24} />
                {t("printLabels")}
              </Button>
            </UnavailableTip>
          )}
        </header>

        <div className="flex flex-col gap-2 @4xl/wl:flex-row @4xl/wl:items-center">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            startIcon={<Icon name="search-normal-1" size={16} />}
            className="@4xl/wl:w-75"
          />
          <Segmented
            size="sm"
            value={filter}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="hidden @4xl/wl:ms-auto @4xl/wl:flex *:h-6"
            options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`, { n: s ? s.counts[f] : "–" }) }))}
          />
          <Segmented
            size="sm"
            value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="*:h-6 @4xl/wl:hidden"
            options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${f}`, { n: s ? s.counts[f] : "–" }) }))}
          />
        </div>

        <Orders src={src} wide={wide} onCollect={setCollecting} onClear={() => (setQuery(""), setFilter("all"))} />
      </section>

      {collecting && <CollectLive order={collecting} onOpenChange={(o) => !o && setCollecting(null)} onCollected={src.applyOrder} />}
    </LabFrame>
  )
}

/* ------------------------------------------------------------------ rows */

function Orders({ src, wide, onCollect, onClear }: { src: WorklistSource; wide: boolean | null; onCollect: (o: ApiWorklistOrder) => void; onClear: () => void }) {
  const t = useTranslations("labs.worklist")
  const tcm = useTranslations("common")
  const rows = src.rows

  if (src.state === "loading" || wide === null) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
        {Array.from({ length: wide === false ? PAGE_COMPACT : PAGE_WIDE }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }
  if (src.state === "error") {
    return (
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-12"
        actions={
          <Button variant="outline" size="sm" onClick={src.reload}>
            {tcm("actions.tryAgain")}
          </Button>
        }
      />
    )
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon="glass"
        title={t("empty")}
        description={t("emptyText")}
        className="py-12"
        actions={
          <Button variant="outline" onClick={onClear}>
            {t("clear")}
          </Button>
        }
      />
    )
  }

  return (
    <div className={cn("flex flex-col gap-4", src.busy && "opacity-60")} aria-busy={src.busy}>
      {wide ? <OrdersTable rows={rows} now={src.now} onCollect={onCollect} /> : <OrderCards rows={rows} now={src.now} />}
      {wide ? (
        <footer className="flex items-center gap-3">
          <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: rows.length, total: src.total })}</span>
          {src.hasMore && (
            <Button variant="outline" size="sm" onClick={src.showMore} disabled={src.loadingMore}>
              {t("showMore")}
            </Button>
          )}
        </footer>
      ) : (
        src.hasMore && (
          <Button variant="outline" className="w-full" onClick={src.showMore} disabled={src.loadingMore}>
            {t("showMoreMobile", { n: src.total - rows.length })}
          </Button>
        )
      )}
    </div>
  )
}

/** The status line ("Resulted 10:52", "Waiting 19 min"…): the server gives the instant, the screen counts from it. */
function useLineText() {
  const t = useTranslations("labs.worklist")
  const { t: tl } = useLabText()
  return (o: ApiWorklistOrder, now: number) => {
    const { kind, at, reason } = o.line
    if (!at) return ""
    if (kind === "collect") return t("line.collect", { n: minutesSince(at, now), sex: o.patient.sex })
    if (kind === "rejected") return reason ? t("line.rejected", { reason: tl(`reject.${reason}` as "reject.hemolyzed"), time: riyadhTime(at) }) : ""
    return t(`line.${kind}`, { time: riyadhTime(at) })
  }
}

function PatientWho({ o, sub }: { o: ApiWorklistOrder; sub: React.ReactNode }) {
  const { ar } = useLabText()
  const linked = isModuleEnabled("patients") && can("patients")
  const name = <span className="truncate text-sm font-medium text-foreground">{ar ? o.patient.name_ar : o.patient.name_en}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{o.patient.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {linked ? (
          <Link href={patientHref(String(o.patient.id))} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {name}
          </Link>
        ) : (
          name
        )}
        <span className="truncate text-xs text-muted-foreground tabular-nums">{sub}</span>
      </div>
    </div>
  )
}

/** Test chips: the first `n` tests, then "+rest". */
function TestChips({ o, n }: { o: ApiWorklistOrder; n: number }) {
  const { ar } = useLabText()
  const more = o.tests_count - n
  return (
    <div className="flex flex-wrap items-center gap-1">
      {o.tests.slice(0, n).map((x) => (
        <LabChip key={x.code} className="h-6">
          {(ar ? x.name_ar : x.name_en) ?? x.code}
        </LabChip>
      ))}
      {more > 0 && (
        <LabChip className="h-6">
          <Latin>{`+${more}`}</Latin>
        </LabChip>
      )}
    </div>
  )
}

/**
 * The row's action, by status and what the user may do (named permissions from the API). A row that offers the user no other action shows
 * View, which needs no more than the page itself (D553).
 */
function RowAction({ o, onCollect }: { o: ApiWorklistOrder; onCollect: (o: ApiWorklistOrder) => void }) {
  const t = useTranslations("labs.worklist")
  const mayCollect = useHolds("lab.samples.collect")
  const mayEnter = useHolds("lab.results.enter")
  const s = o.status
  const variant = s === "collect" || s === "validate" ? "default" : "outline"
  const view = (
    <Button size="sm" variant="outline" asChild>
      <Link href={orderHref(o.no)}>{t("action.ready")}</Link>
    </Button>
  )
  if (s === "collect" || s === "rejected") {
    if (!mayCollect) return view
    return (
      <Button size="sm" variant={variant} onClick={() => onCollect(o)}>
        {t(`action.${s}`)}
      </Button>
    )
  }
  if (s === "lab" && !mayEnter) return view
  return (
    <Button size="sm" variant={variant} asChild>
      <Link href={orderHref(o.no, s === "lab" ? "entry" : "results")}>{t(`action.${s}`)}</Link>
    </Button>
  )
}

function CriticalMark({ size }: { size: 16 | 18 }) {
  const t = useTranslations("labs.worklist")
  return <Icon name="danger" size={size} className="text-destructive" label={t("critical")} />
}

function OrdersTable({ rows, now, onCollect }: { rows: ApiWorklistOrder[]; now: number; onCollect: (o: ApiWorklistOrder) => void }) {
  const t = useTranslations("labs.worklist")
  const { age, ar } = useLabText()
  const lineOf = useLineText()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[118px]" />
          <col />
          <col className="w-[228px]" />
          <col className="w-[144px]" />
          <col className="w-[84px]" />
          <col className="w-[148px]" />
          <col className="w-[136px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.order")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.tests")}</th>
            <th className={th}>{t("col.doctor")}</th>
            <th className={th}>{t("col.priority")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const years = o.patient.age_months === null ? "" : age({ ageMonths: o.patient.age_months })
            const sub = ar ? (
              <>
                {years} · <Latin>{o.patient.mrn}</Latin>
              </>
            ) : (
              `${o.patient.mrn} · ${years}`
            )
            return (
              <tr key={o.no} className={cn("border-t", o.critical && "bg-destructive-soft")}>
                <td className={td}>
                  <span dir="ltr" className="inline-flex items-center gap-1.5 text-xs text-foreground tabular-nums">
                    {o.critical && <CriticalMark size={16} />}
                    {o.no}
                  </span>
                </td>
                <td className={td}>
                  <PatientWho o={o} sub={sub} />
                </td>
                <td className={td}>
                  <TestChips o={o} n={2} />
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{o.doctor ? (ar ? o.doctor.name_ar : o.doctor.name_en) : ""}</td>
                <td className={td}>
                  <PriorityChip priority={o.priority} />
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-0.5">
                    <LabStatusBadge status={o.status} />
                    <span className="text-xs text-muted-foreground tabular-nums">{lineOf(o, now)}</span>
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction o={o} onCollect={onCollect} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OrderCards({ rows, now }: { rows: ApiWorklistOrder[]; now: number }) {
  const t = useTranslations("labs.worklist")
  const { ar } = useLabText()
  const lineOf = useLineText()
  return (
    <ul className="flex flex-col">
      {rows.map((o) => {
        const sub = ar ? (
          <>
            <Latin>{o.patient.mrn}</Latin> · <Latin>{o.no}</Latin>
          </>
        ) : (
          `${o.no} · ${o.patient.mrn}`
        )
        return (
          <li key={o.no} className="flex flex-col gap-2 border-b py-3 last:border-b-0">
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <PatientWho o={o} sub={sub} />
              </div>
              {o.critical && <CriticalMark size={18} />}
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href={orderHref(o.no)} aria-label={t("openOrder", { no: o.no })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            </div>
            <TestChips o={o} n={3} />
            <div className="flex flex-wrap items-center gap-1.5">
              <LabStatusBadge status={o.status} />
              <PriorityChip priority={o.priority} />
              <span className="text-xs text-muted-foreground tabular-nums">{lineOf(o, now)}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
