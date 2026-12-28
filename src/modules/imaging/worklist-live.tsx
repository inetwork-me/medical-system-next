"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { saveBlob } from "@/lib/export/files"
import { exportImagingWorklist, type ApiImagingWorklistFilter, type ApiImagingWorklistOrder } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { minutesSince, riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { CheckInLive } from "./check-in-live"
import { ImagingFrame } from "./frame"
import { NEW_SCAN_HREF, examHref } from "./href"
import { ImgChip, Latin, OrderStatusBadge, PriorityChip, ltrRun } from "./parts"
import { ScanDoneLive } from "./scan-done-live"
import { StartScanLive } from "./start-scan-live"
import { useImgText } from "./text"
import { allImagingOrders, useImagingWorklist, type ImagingWorklistSource } from "./worklist-source"

/** First page: 8 rows on desktop (table), 6 cards on tablet / mobile. The table shows from a 896px container (as the design). */
const PAGE_WIDE = 8
const PAGE_COMPACT = 6
const WIDE_FROM = 896
const FILTERS: ApiImagingWorklistFilter[] = ["all", "to_scan", "to_report", "to_sign", "reported"]
/** The compact filter keeps the three the design shows. */
const FILTERS_COMPACT: ApiImagingWorklistFilter[] = ["all", "to_scan", "to_report"]
const FILTER_TEXT = { all: "all", to_scan: "toScan", to_report: "toReport", to_sign: "toSign", reported: "reported" } as const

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

type RowOn = { start: (o: ApiImagingWorklistOrder) => void; done: (o: ApiImagingWorklistOrder) => void; checkIn: (mrn: string) => void }

/**
 * Imaging · Worklist (module home) on the real API: 4 KPIs from one summary call, then "Today's worklist": search, status filter, the
 * orders table (wide) or cards (compact), "Showing n of N" and Show more, all from the server. The row action follows the exams and what
 * the user may do: Check in, Start scan, Rescan, Scan done; Sign, Write report and View wait for their pages. The page asks again every
 * 20 seconds while it is visible.
 */
export function WorklistLive() {
  const t = useTranslations("imaging.worklist")
  const tl = useTranslations("physiotherapy.plans")
  const tav = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const canOrder = useHolds("imaging.orders.create")
  const exportAll = useHolds("imaging.export")
  const exportOwn = useHolds("imaging.export.own")
  const canCheckIn = useHolds("imaging.checkin")
  const seesCritical = useHolds("imaging.unreleased.view")
  const [filter, setFilter] = React.useState<ApiImagingWorklistFilter>("all")
  const [query, setQuery] = React.useState("")
  const [starting, setStarting] = React.useState<ApiImagingWorklistOrder | null>(null)
  const [ending, setEnding] = React.useState<ApiImagingWorklistOrder | null>(null)
  const [checkIn, setCheckIn] = React.useState<{ mrn?: string } | null>(null)
  const [printing, setPrinting] = React.useState<ApiImagingWorklistOrder[] | null>(null)
  const [preparing, setPreparing] = React.useState(false)
  const sectionRef = React.useRef<HTMLElement | null>(null)
  const wide = useWide(sectionRef)
  const src = useImagingWorklist(filter, query, wide === null ? null : wide ? PAGE_WIDE : PAGE_COMPACT)
  const s = src.summary
  const day = s?.date ?? riyadhToday()
  const subtitle = t("subtitle", { date: `${dates.weekdayShort(day)} ${dates.dayMonth(day)}` })
  const on = React.useMemo<RowOn>(() => ({ start: setStarting, done: setEnding, checkIn: (mrn) => setCheckIn({ mrn }) }), [])

  const [exporting, setExporting] = React.useState(false)
  const leaving = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => leaving.current?.abort(), [])

  const exportList = async () => {
    const asking = new AbortController()
    leaving.current = asking
    setExporting(true)
    try {
      const blob = await exportImagingWorklist({ status: filter, search: query, locale: locale === "ar" ? "ar" : "en" }, asking.signal)
      if (asking.signal.aborted) return
      if (!blob) {
        toast.message(tl("exportLater"), { description: tl("exportLaterText") })
        return
      }
      const file = `imaging-worklist-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: t("exportedText", { file }) })
    } catch {
      if (asking.signal.aborted) return
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
    } finally {
      if (!asking.signal.aborted) setExporting(false)
    }
  }

  const print = async () => {
    setPreparing(true)
    try {
      setPrinting(await allImagingOrders(filter, query))
    } catch {
      toast.error(t("printFailed"), { retry: () => void print() })
    } finally {
      setPreparing(false)
    }
  }

  return (
    <ImagingFrame
      counts={s ? { worklist: s.counts.all, scanners: s.counts.to_scan, reading: s.counts.reading } : undefined}
      actions={
        <>
          {(exportAll || exportOwn) && (
            <Button variant="outline" disabled={exporting} onClick={() => void exportList()}>
              <Icon name="export" size={24} />
              {t("export")}
            </Button>
          )}
          {canOrder && (
            <Button asChild>
              <Link href={NEW_SCAN_HREF}>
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
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" data-tour="kpis">
        {!s ? (
          Array.from({ length: seesCritical ? 4 : 3 }, (_, i) => <Skeleton key={i} className="h-37 w-full rounded-xl" />)
        ) : (
          <>
            <StatCard
              icon="scan"
              tile="accent"
              label={t("kpi.exams")}
              value={s.counts.all}
              delta={s.change_pct === null ? undefined : `${s.change_pct > 0 ? "+" : ""}${s.change_pct}%`}
              deltaTone="info"
              caption={s.change_pct === null ? undefined : t("kpi.vsLast", { day: dates.weekdayShort(day) })}
              className="max-md:p-4"
            />
            <StatCard
              icon="monitor"
              tile="warning"
              label={t("kpi.toScan")}
              value={s.counts.to_scan}
              delta={s.to_scan_stat ? t("kpi.stat", { n: s.to_scan_stat }) : undefined}
              deltaTone="warning"
              caption={s.longest_wait_min !== null ? t("kpi.longest", { n: s.longest_wait_min }) : undefined}
              className="max-md:p-4"
            />
            <StatCard
              icon="timer-1"
              tile="info"
              label={t("kpi.toReport")}
              value={s.counts.to_report}
              delta={s.avg_read_min !== null ? t("kpi.avg", { n: s.avg_read_min }) : undefined}
              deltaTone="info"
              caption={s.avg_read_min !== null ? t("kpi.avgCaption") : undefined}
              className="max-md:p-4"
            />
            {seesCritical && (
              <StatCard
                icon="danger"
                tile="destructive"
                label={t("kpi.critical")}
                value={s.critical ? s.critical.count : <span className="text-base font-medium text-muted-foreground">{tav("notAvailable")}</span>}
                delta={s.critical ? (s.critical.count ? t("kpi.notCalled") : t("kpi.allCalled")) : undefined}
                deltaTone={s.critical?.count ? "destructive" : "success"}
                caption={s.critical?.count && s.critical.call_by ? <bdi>{t("kpi.callBy", { time: riyadhTime(s.critical.call_by) })}</bdi> : undefined}
                className="max-md:p-4"
              />
            )}
          </>
        )}
      </div>

      <section ref={sectionRef} aria-labelledby="img-today" data-tour="list" className="@container/wl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/wl:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="img-today" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {canCheckIn && (
            <Button data-flow="im-check-in" variant="outline" size="sm" onClick={() => setCheckIn({})}>
              <Icon name="scan-barcode" size={20} />
              <span className="max-sm:sr-only">{t("checkIn")}</span>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void print()} disabled={preparing || printing !== null}>
            <Icon name="printer" size={20} />
            <span className="max-sm:sr-only">{t("print")}</span>
          </Button>
        </header>

        <div className="flex flex-col gap-2 @4xl/wl:flex-row @4xl/wl:items-center">
          <Input
            data-flow="im-search"
            type="search"
            value={query}
            maxLength={100}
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
            options={FILTERS.map((f) => ({ value: f, label: t(`filter.${FILTER_TEXT[f]}`, { n: s ? s.counts[f] : "–" }) }))}
          />
          <Segmented
            size="sm"
            value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="*:h-6 @4xl/wl:hidden"
            options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${FILTER_TEXT[f]}`, { n: s ? s.counts[f] : "–" }) }))}
          />
        </div>

        <Orders src={src} wide={wide} on={on} onClear={() => (setQuery(""), setFilter("all"))} />
      </section>

      {starting && <StartScanLive order={starting} onOpenChange={(o) => !o && setStarting(null)} onStarted={src.applyOrder} onChanged={src.refresh} />}
      {ending && <ScanDoneLive order={ending} onOpenChange={(o) => !o && setEnding(null)} onDone={src.applyOrder} onChanged={src.refresh} />}
      {checkIn && <CheckInLive initialMrn={checkIn.mrn} onOpenChange={(o) => !o && setCheckIn(null)} onChanged={src.refresh} />}
      {printing && <PrintedList rows={printing} title={t("title")} subtitle={subtitle} now={src.now} onDone={() => setPrinting(null)} />}
    </ImagingFrame>
  )
}

/* ------------------------------------------------------------------ rows */

function Orders({ src, wide, on, onClear }: { src: ImagingWorklistSource; wide: boolean | null; on: RowOn; onClear: () => void }) {
  const t = useTranslations("imaging.worklist")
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
        icon="scan"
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
      {wide ? <OrdersTable rows={rows} now={src.now} on={on} /> : <OrderCards rows={rows} now={src.now} />}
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

/** The status line ("Waiting 19 min", "Scanning since 10:20"...): the server gives the instant, the screen counts from it. */
function useLineText() {
  const t = useTranslations("imaging.worklist.line")
  return (o: ApiImagingWorklistOrder, now: number) => {
    const { kind, at } = o.line
    if (kind === "not_here") return t("notHere")
    if (!at) return ""
    const time = riyadhTime(at)
    if (kind === "waiting") return t("toScan", { n: minutesSince(at, now) })
    if (kind === "scanning") return t("scanning", { time })
    if (kind === "to_report") return t("toReport", { time })
    if (kind === "to_sign") return t("toSign", { time })
    if (kind === "sent") return t("sent", { time })
    // The reason of a rescan comes with the page that asks for one.
    return kind === "rescan" ? ltrRun(time) : ""
  }
}

function PatientWho({ o, sub }: { o: ApiImagingWorklistOrder; sub: React.ReactNode }) {
  const { ar } = useImgText()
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

/** Exam chips: the first `n` exams, then "+rest". */
function ExamChips({ o, n }: { o: ApiImagingWorklistOrder; n: number }) {
  const { ar } = useImgText()
  const more = o.exams.length - n
  return (
    <div className="flex flex-wrap items-center gap-1">
      {o.exams.slice(0, n).map((e) => (
        <ImgChip key={e.exam_no} className="h-6">
          {ar ? e.name_ar : e.name_en}
        </ImgChip>
      ))}
      {more > 0 && (
        <ImgChip className="h-6">
          <Latin>{`+${more}`}</Latin>
        </ImgChip>
      )}
    </div>
  )
}

/**
 * The row's action. A scan that can go on comes first (Scan done, Start scan or Rescan, Check in), whatever the order's other exams wait
 * for; then the report step, or View. Write opens the first exam that waits for its report (IMG-05); Sign and View open the order (IMG-06).
 */
function RowAction({ o, on }: { o: ApiImagingWorklistOrder; on: RowOn }) {
  const t = useTranslations("imaging.worklist.action")
  const td = useTranslations("imaging.done")
  const mayScan = useHolds("imaging.scans.run")
  const mayCheckIn = useHolds("imaging.checkin")
  const mayWrite = useHolds("imaging.reports.write")
  const maySee = useHolds("imaging.unreleased.view")
  const has = (...s: ApiImagingWorklistOrder["exams"][number]["status"][]) => o.exams.some((e) => s.includes(e.status))

  if (mayScan && has("scanning")) {
    return (
      <Button size="sm" onClick={() => on.done(o)}>
        {td("action")}
      </Button>
    )
  }
  if (mayScan && has("checked_in", "rescan")) {
    const again = !has("checked_in")
    return (
      <Button data-flow="im-start-scan" size="sm" variant={again ? "outline" : "default"} onClick={() => on.start(o)}>
        {t(again ? "rescan" : "start")}
      </Button>
    )
  }
  if (mayCheckIn && has("ordered")) {
    return (
      <Button size="sm" variant="outline" onClick={() => on.checkIn(o.patient.mrn)}>
        {t("checkIn")}
      </Button>
    )
  }
  const toWrite = mayWrite && maySee && o.status === "to_report" ? o.exams.find((e) => e.status === "to_report") : undefined
  if (toWrite) {
    return (
      <Button size="sm" variant="outline" asChild>
        <Link href={examHref(o.no, "write", { exam: toWrite.exam_no })}>{t("write")}</Link>
      </Button>
    )
  }
  const label = o.status === "to_sign" && can("imaging", "approve") ? "sign" : "view"
  return (
    <Button size="sm" variant={label === "sign" ? "default" : "outline"} asChild>
      <Link href={examHref(o.no)}>{t(label)}</Link>
    </Button>
  )
}

function OrdersTable({ rows, now, on }: { rows: ApiImagingWorklistOrder[]; now: number; on: RowOn }) {
  const t = useTranslations("imaging.worklist")
  const { age, ar } = useImgText()
  const lineOf = useLineText()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="overflow-hidden rounded-lg border">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[118px]" />
          <col />
          <col className="w-[236px]" />
          <col className="w-[150px]" />
          <col className="w-[84px]" />
          <col className="w-[150px]" />
          <col className="w-[128px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.order")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.exams")}</th>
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
                {years && `${years} · `}
                <Latin>{o.patient.mrn}</Latin>
              </>
            ) : (
              [o.patient.mrn, years].filter(Boolean).join(" · ")
            )
            return (
              <tr key={o.no} className="border-t">
                <td className={td}>
                  <Link data-flow="im-open-order" href={examHref(o.no)} dir="ltr" className="inline-flex items-center gap-1.5 rounded-sm text-xs text-foreground tabular-nums outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {o.no}
                  </Link>
                </td>
                <td className={td}>
                  <PatientWho o={o} sub={sub} />
                </td>
                <td className={td}>
                  <ExamChips o={o} n={2} />
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{o.doctor ? (ar ? o.doctor.name_ar : o.doctor.name_en) : ""}</td>
                <td className={td}>
                  <PriorityChip priority={o.priority} />
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-0.5">
                    <OrderStatusBadge status={o.status} />
                    <span className="text-xs text-muted-foreground tabular-nums">{lineOf(o, now)}</span>
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction o={o} on={on} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OrderCards({ rows, now }: { rows: ApiImagingWorklistOrder[]; now: number }) {
  const t = useTranslations("imaging.worklist")
  const { ar } = useImgText()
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
              <Button variant="ghost" size="icon-sm" asChild>
                <Link data-flow="im-open-order" href={examHref(o.no)} aria-label={t("openOrder", { no: o.no })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            </div>
            <ExamChips o={o} n={3} />
            <div className="flex flex-wrap items-center gap-1.5">
              <OrderStatusBadge status={o.status} />
              <PriorityChip priority={o.priority} />
              <span className="text-xs text-muted-foreground tabular-nums">{lineOf(o, now)}</span>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ print */

/** The filtered list on paper: it sits next to the page (hidden on screen), opens the browser's print window once and goes away. */
function PrintedList({ rows, title, subtitle, now, onDone }: { rows: ApiImagingWorklistOrder[]; title: string; subtitle: string; now: number; onDone: () => void }) {
  const t = useTranslations("imaging.worklist")
  const tr = useTranslations("imaging")
  const { ar } = useImgText()
  const lineOf = useLineText()
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    const id = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("afterprint", done)
    }
  }, [])
  const cell = "border-b px-1.5 py-1.5 text-start align-top"
  return createPortal(
    <div data-imaging-list className="hidden bg-white text-xs text-black print:block">
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="pb-3">{subtitle}</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {(["order", "patient", "exams", "doctor", "priority", "status"] as const).map((k) => (
              <th key={k} className={cn(cell, "font-semibold")}>
                {t(`col.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => (
            <tr key={o.no} className="break-inside-avoid">
              <td className={cell}>
                <Latin>{o.no}</Latin>
              </td>
              <td className={cell}>
                {ar ? o.patient.name_ar : o.patient.name_en}
                <br />
                <Latin>{o.patient.mrn}</Latin>
              </td>
              <td className={cell}>{o.exams.map((e) => (ar ? e.name_ar : e.name_en)).join(ar ? "، " : ", ")}</td>
              <td className={cell}>{o.doctor ? (ar ? o.doctor.name_ar : o.doctor.name_en) : ""}</td>
              <td className={cell}>{tr(`priority.${o.priority}`)}</td>
              <td className={cell}>{[tr(`status.${o.status}`), lineOf(o, now)].filter(Boolean).join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body
  )
}
