"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import {
  ApiError,
  getAppointmentReport,
  type ApiAppointmentCancelReason,
  type ApiAppointmentLeadBucket,
  type ApiAppointmentLongWait,
  type ApiAppointmentReport,
  type ApiAppointmentReportFigures,
  type ApiAppointmentReportFilters,
  type ApiAppointmentReportKey,
  type ApiAppointmentReportName,
  type ApiAppointmentReportPeriodKey,
  type ApiAppointmentUtilisationRow,
  type ApiAppointmentVolumeRow,
} from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { HBars, Kpis, ReportCard, ReportFilters, ReportTable, VBars, type Column, type Kpi } from "@/components/reports/parts"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { IfCan, NoAccessCard } from "@/components/shell/permissions"
import { Button } from "@/components/ui/button"
import { useTabCounts } from "../calendar/data"
import { CompletionBar, Grid2, Heatmap, Item, UTIL_BAR, useWeekday, utilTone, WEEKDAYS } from "./bits"
import { axisOf, hoursOf, peak, percent, percentChange, riyadhTime, signedDiff, topWeekdays, trend } from "./figures"

/* ================================================================== data */

const POLL_MS = 2000
/** About a minute: the first summary of a branch takes seconds, so a longer wait is a failure the user should see. */
const POLLS = 30

type Load<K extends ApiAppointmentReportKey> = { data: ApiAppointmentReport<K> | null; loading: boolean; failed: boolean; forbidden: boolean }

/**
 * One report from the API. The last answer stays on screen while the next one loads, so a filter change never blanks the page. While
 * the first summary of a branch is being made the API says `building`, and the page asks again.
 */
function useReport<K extends ApiAppointmentReportKey>(report: K, filters: ApiAppointmentReportFilters): Load<K> & { retry: () => void } {
  const [state, setState] = React.useState<Load<K>>({ data: null, loading: true, failed: false, forbidden: false })
  const [tick, setTick] = React.useState(0)
  const { period, clinic, doctor } = filters

  React.useEffect(() => {
    const ctl = new AbortController()
    let timer = 0
    const read = (left: number) => {
      getAppointmentReport(report, { period, clinic, doctor }, ctl.signal)
        .then(({ data }) => {
          if (ctl.signal.aborted) return
          const waiting = data.building && left > 0
          setState({ data, loading: waiting, failed: data.building && !waiting, forbidden: false })
          if (waiting) timer = window.setTimeout(() => read(left - 1), POLL_MS)
        })
        .catch((e: unknown) => {
          if (ctl.signal.aborted) return
          // The filter lists of the last answer stay, so the user can go back to what worked.
          setState((s) => ({ data: s.data, loading: false, failed: true, forbidden: e instanceof ApiError && e.status === 403 }))
        })
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- back to loading when the request changes
    setState((s) => ({ ...s, loading: true, failed: false }))
    read(POLLS)
    return () => {
      ctl.abort()
      window.clearTimeout(timer)
    }
  }, [report, period, clinic, doctor, tick])

  return { ...state, retry: () => setTick((n) => n + 1) }
}

/* ================================================================== helpers */

/** The name in the page's language; the other one when it is missing. */
function useName() {
  const locale = useLocale()
  return (en: string | null | undefined, ar: string | null | undefined) => (locale === "ar" ? ar || en : en || ar) || "—"
}

function useInt() {
  const format = useFormatter()
  return (v: number) => format.number(Math.round(v), "integer")
}

const useNotAvailable = () => useTranslations("common.availability")("notAvailable")

/** A chart card shows this many doctors at most; the table under it holds them all, page by page. */
const BARS = 10
const CLINIC_COLORS = ["bg-chart-1", "bg-chart-2", "bg-chart-4", "bg-chart-3", "bg-chart-5"]

function DoctorCell({ row }: { row: { name_en: string; name_ar: string; clinic_en: string | null; clinic_ar: string | null } }) {
  const name = useName()
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate">{name(row.name_en, row.name_ar)}</span>
      <span className="truncate text-xs text-muted-foreground">{name(row.clinic_en, row.clinic_ar)}</span>
    </span>
  )
}

/* ================================================================== shell */

const FRESH: ApiAppointmentReportFilters = { period: "latest", clinic: "all", doctor: "all" }

type BodyProps<K extends ApiAppointmentReportKey> = { figures: ApiAppointmentReportFigures[K]; range: string; onRefresh: () => void }

/**
 * One appointment report on the API (APT-07): the same header, tabs, filters and cards as the sample page, with the server's figures.
 * Export waits for its own story, so it is switched off and says so.
 */
export function LiveAppointmentReport({ report }: { report: ApiAppointmentReportKey }) {
  switch (report) {
    case "volume":
      return <Shell report="volume">{(p) => <VolumeBody {...p} />}</Shell>
    case "no-shows":
      return <Shell report="no-shows">{(p) => <NoShowsBody {...p} />}</Shell>
    case "utilisation":
      return <Shell report="utilisation">{(p) => <UtilisationBody {...p} />}</Shell>
    case "waiting-time":
      return <Shell report="waiting-time">{(p) => <WaitingBody {...p} />}</Shell>
    case "channels":
      return <Shell report="channels">{(p) => <ChannelsBody {...p} />}</Shell>
    case "reminders":
      return <Shell report="reminders">{(p) => <RemindersBody {...p} />}</Shell>
  }
}

function Shell<K extends ApiAppointmentReportKey>({ report, children }: { report: K; children: (body: BodyProps<K>) => React.ReactNode }) {
  const t = useTranslations("appointments.reports")
  const tn = useTranslations("shell.nav")
  const na = useNotAvailable()
  const dates = useDates()
  const name = useName()
  const tabs = useTabCounts(true)
  const [f, setF] = React.useState<ApiAppointmentReportFilters>(FRESH)
  const load = useReport(report, f)
  const { data } = load
  const doctors = (data?.doctors ?? []).filter((d) => f.clinic === "all" || String(d.clinic_id) === f.clinic)

  return (
    <PageContainer>
      <PageTitle
        title={t(`cards.${report as ApiAppointmentReportKey}.title`)}
        back="/appointments/reports"
        crumbs={[
          { label: tn("appointments"), href: "/appointments" },
          { label: t("back"), href: "/appointments/reports" },
        ]}
      />
      <Button variant="outline" size="sm" className="w-fit md:hidden" asChild>
        <Link href="/appointments/reports">
          <Icon name="arrow-left" size={20} />
          {t("back")}
        </Link>
      </Button>
      <PageHeader
        tabs={<ModuleTabsNav module="appointments" counts={tabs ?? undefined} />}
        actions={
          <>
            <Button variant="outline" onClick={() => window.print()}>
              <Icon name="printer" size={20} />
              {t("print")}
            </Button>
            <IfCan module="appointments" action="export">
              <span title={na} className="inline-flex">
                <Button disabled aria-label={`${t("export")} · ${na}`}>
                  <Icon name="export" size={20} />
                  {t("export")}
                </Button>
              </span>
            </IfCan>
          </>
        }
      />
      {load.forbidden ? (
        <NoAccessCard module="appointments" action="view" />
      ) : (
        <>
          <ReportFilters
            selects={[
              {
                label: t("filter.period"),
                value: f.period,
                onChange: (v) => setF((s) => ({ ...s, period: v as ApiAppointmentReportPeriodKey })),
                options: (data?.periods ?? [{ key: f.period, from: "", to: "" }]).map((p) => ({ value: p.key, label: p.from ? dates.dayRange(p.from, p.to) : "…" })),
                width: "md:w-40.5",
              },
              {
                label: t("filter.clinic"),
                value: f.clinic,
                onChange: (v) => setF((s) => ({ ...s, clinic: v, doctor: "all" })),
                options: [{ value: "all", label: t("filter.allClinics") }, ...(data?.clinics ?? []).map((c) => ({ value: String(c.id), label: name(c.name_en, c.name_ar) }))],
              },
              {
                label: t("filter.doctor"),
                value: f.doctor,
                onChange: (v) => setF((s) => ({ ...s, doctor: v })),
                options: [{ value: "all", label: t("filter.allDoctors") }, ...doctors.map((d) => ({ value: String(d.id), label: name(d.name_en, d.name_ar) }))],
              },
            ]}
          />
          {load.failed ? (
            <Failed onRetry={load.retry} />
          ) : !data?.figures ? (
            <Skeleton />
          ) : (
            <div className={cn("flex flex-col gap-4 transition-opacity md:gap-6", load.loading && "opacity-60")} aria-busy={load.loading}>
              {children({ figures: data.figures, range: dates.dayRange(data.period.from, data.period.to), onRefresh: load.retry })}
            </div>
          )}
        </>
      )}
    </PageContainer>
  )
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("appointments.reports")
  const ta = useTranslations("common.actions")
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
      <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-sm font-medium">{t("loadFailed")}</p>
        <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        {ta("tryAgain")}
      </Button>
    </div>
  )
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy>
      <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} className="h-28" />
        ))}
      </div>
      <SkeletonCard className="h-64" />
    </div>
  )
}

/** A chart with nothing to draw. */
function NoRows() {
  const t = useTranslations("common.report")
  return <EmptyState icon="search-normal-1" title={t("noRows")} description={t("noRowsText")} />
}

/* ================================================================== 1 · volume */

function VolumeBody({ figures: g, range, onRefresh }: BodyProps<"volume">) {
  const t = useTranslations("appointments.reports")
  const na = useNotAvailable()
  const name = useName()
  const n = useInt()
  const { appointments: a, daily_average: avg, completed, telehealth: tele } = g.kpis
  const kpis: Kpi[] = [
    { icon: "calendar-tick", label: t("volume.kAppts"), value: n(a.now), delta: percentChange(a.now, a.before), tone: trend(a.now, a.before, "up"), caption: t("vsPrev") },
    { icon: "chart-2", label: t("volume.kAvg"), value: avg.now === null ? "—" : n(avg.now), delta: t("volume.kAvgDelta", { n: avg.open_days }), tone: "info", caption: t("volume.kAvgCap") },
    { icon: "tick-circle", tile: "success", label: t("volume.kDone"), value: percent(completed.pct), delta: n(completed.count), tone: "success", caption: t("volume.kDoneCap") },
    { icon: "video", label: t("volume.kTele"), value: percent(tele.pct), delta: points(t, tele.pct, tele.before_pct), tone: "info", caption: t("vsPrev") },
  ]
  const days = g.per_day.map((d) => d.value)
  const axis = axisOf(days, 20)
  const clinicMax = Math.max(1, ...g.by_clinic.map((c) => c.value))
  const cols: Column<ApiAppointmentVolumeRow>[] = [
    { key: "doctor", head: t("col.doctor"), width: "minmax(0,2.5fr)", cell: (d) => <DoctorCell row={d} /> },
    { key: "booked", head: t("volume.booked"), cell: (d) => n(d.booked) },
    { key: "completed", head: t("volume.completed"), cell: (d) => n(d.completed) },
    { key: "cancelled", head: t("volume.cancelled"), cell: (d) => n(d.cancelled) },
    { key: "noShow", head: t("volume.noShow"), cell: (d) => n(d.no_shows) },
    { key: "completion", head: t("volume.completion"), width: "minmax(0,1.3fr)", cell: (d) => (d.completion_pct === null ? "—" : <CompletionBar pct={d.completion_pct} />) },
  ]
  return (
    <>
      <Kpis items={kpis} />
      <ReportCard title={t("volume.perDay")} description={g.fridays_closed ? t("volume.perDaySub", { range }) : range} onRefresh={onRefresh}>
        <VBars values={days} labels={g.per_day.map((d) => String(Number(d.day.slice(8, 10))))} vmax={axis.vmax} ticks={axis.ticks} highlight={peak(days) ?? -1} height={180} ariaLabel={t("volume.perDay")} />
      </ReportCard>
      <Grid2>
        <ReportCard title={t("volume.byClinic")} description={t("volume.byClinicSub", { n: n(a.now) })} onRefresh={onRefresh}>
          {g.by_clinic.length > 0 ? (
            <HBars
              rows={g.by_clinic.slice(0, BARS).map((c, i) => ({ key: String(c.id), label: name(c.name_en, c.name_ar), value: n(c.value), amount: c.value, color: CLINIC_COLORS[i % CLINIC_COLORS.length] }))}
              vmax={clinicMax * 1.1}
            />
          ) : (
            <NoRows />
          )}
        </ReportCard>
        <ReportCard title={t("volume.byType")} description={t("volume.byTypeSub")} onRefresh={onRefresh}>
          <EmptyState icon="chart-2" title={na} />
        </ReportCard>
      </Grid2>
      <ReportCard title={t("volume.byDoctor")} description={t("volume.byDoctorSub")} onRefresh={onRefresh}>
        <ReportTable
          rows={g.by_doctor}
          columns={cols}
          rowKey={(d) => String(d.id)}
          item={(d) => (
            <Item title={name(d.name_en, d.name_ar)} sub={t("volume.item", { clinic: name(d.clinic_en, d.clinic_ar), booked: n(d.booked), noShow: n(d.no_shows) })} end={percent(d.completion_pct)} />
          )}
        />
      </ReportCard>
    </>
  )
}

/** "+3 pts" against the days before. */
function points(t: ReturnType<typeof useTranslations<"appointments.reports">>, now: number | null, before: number | null): string | undefined {
  const d = signedDiff(now, before)
  return d === undefined ? undefined : t("pts", { n: d })
}

/* ================================================================== 2 · no-shows & cancellations */

const REASONS: ApiAppointmentCancelReason[] = ["patient", "rescheduled", "doctor", "mistake", "none"]

function NoShowsBody({ figures: g, onRefresh }: BodyProps<"no-shows">) {
  const t = useTranslations("appointments.reports")
  const na = useNotAvailable()
  const format = useFormatter()
  const n = useInt()
  const wday = useWeekday()
  const { rate, cancellations: c, late, lost } = g.kpis
  const kpis: Kpi[] = [
    { icon: "close-circle", tile: "destructive", label: t("noShows.kRate"), value: percent(rate.now), delta: points(t, rate.now, rate.before), tone: trend(rate.now, rate.before, "down"), caption: t("vsPrev") },
    { icon: "calendar-2", tile: "warning", label: t("noShows.kCancel"), value: n(c.count), delta: percent(c.pct), tone: "warning", caption: t("noShows.kCancelCap") },
    { icon: "timer-1", tile: "warning", label: t("noShows.kLate"), value: n(late), delta: t("noShows.kLateDelta"), tone: "warning", caption: t("noShows.kLateCap") },
  ]
  // Money: the API leaves it out for a role without the Reports permission.
  if (lost) {
    kpis.push({ icon: "money-remove", tile: "destructive", label: t("noShows.kLost"), value: lost.sar === null ? "—" : t("sar", { n: n(lost.sar) }), delta: n(lost.slots), tone: "destructive", caption: t("noShows.kLostCap") })
  }
  const byDay = g.by_weekday.map((v) => v ?? 0)
  const axis = axisOf(byDay, 12)
  // 1 November 2026 is a Sunday, so day 1 + i names weekday i in the page's language.
  const [first, second] = topWeekdays(g.by_weekday).map((i) => format.dateTime(new Date(Date.UTC(2026, 10, 1 + i)), { weekday: "long", timeZone: "UTC" }))
  const reasonMax = Math.max(1, ...REASONS.map((k) => g.reasons[k]))
  return (
    <>
      <Kpis items={kpis} />
      <Grid2>
        <ReportCard title={t("noShows.byDay")} description={second ? t("noShows.byDayTopTwo", { first, second }) : first ? t("noShows.byDayTopOne", { first }) : undefined} onRefresh={onRefresh}>
          <VBars values={byDay} labels={WEEKDAYS.map((_, i) => wday(i))} vmax={axis.vmax} ticks={axis.ticks} tick={(v) => `${v}%`} highlight={peak(byDay) ?? -1} height={140} ariaLabel={t("noShows.byDay")} />
        </ReportCard>
        <ReportCard title={t("noShows.reasons")} description={t("noShows.reasonsSub", { n: n(c.count), late: n(late) })} onRefresh={onRefresh}>
          <HBars rows={REASONS.map((k, i) => ({ key: k, label: t(`noShows.reason.${k}`), value: n(g.reasons[k]), amount: g.reasons[k], color: i === 0 ? "bg-warning" : "bg-chart-1" }))} vmax={reasonMax * 1.03} />
        </ReportCard>
      </Grid2>
      {/* The list of patients and the warning wait for their own story. */}
      <ReportCard title={t("noShows.repeat")} description={t("noShows.repeatSub")} onRefresh={onRefresh}>
        <EmptyState
          icon="profile-2user"
          title={na}
          actions={
            <Button variant="outline" size="sm" disabled aria-label={`${t("noShows.warn")} · ${na}`}>
              <Icon name="sms" size={20} />
              {t("noShows.warn")}
            </Button>
          }
        />
      </ReportCard>
    </>
  )
}

/* ================================================================== 3 · doctor utilisation */

function UtilisationBody({ figures: g, range, onRefresh }: BodyProps<"utilisation">) {
  const t = useTranslations("appointments.reports")
  const name = useName()
  const n = useInt()
  const { utilisation: u, idle, overbooked: over, busiest } = g.kpis
  const h = (minutes: number) => t("hours", { n: hoursOf(minutes) })
  const kpis: Kpi[] = [
    { icon: "activity", label: t("utilisation.kUtil"), value: percent(u.now), delta: points(t, u.now, u.before), tone: trend(u.now, u.before, "up"), caption: t("vsPrev") },
    { icon: "timer-1", tile: "warning", label: t("utilisation.kIdle"), value: t("hours", { n: n(idle.minutes / 60) }), delta: n(idle.slots), tone: "warning", caption: t("utilisation.kIdleCap") },
    { icon: "warning-2", tile: "destructive", label: t("utilisation.kOver"), value: n(over.days), ...(over.doctor && { delta: name(over.doctor.name_en, over.doctor.name_ar), tone: "destructive" as const, caption: t("utilisation.kOverCap") }) },
    {
      icon: "chart-2",
      label: t("utilisation.kBusy"),
      value: busiest.hour === null ? "—" : `${busiest.hour}–${busiest.hour + 1}`,
      ...(busiest.weekday !== null && { delta: t(`weekday.${WEEKDAYS[busiest.weekday]}`), tone: "info" as const, caption: t("utilisation.kBusyCap") }),
    },
  ]
  const badge = (p: number | null) => (p === null ? "—" : <StatusBadge tone={utilTone(p)}>{p}%</StatusBadge>)
  const cols: Column<ApiAppointmentUtilisationRow>[] = [
    { key: "doctor", head: t("col.doctor"), width: "minmax(0,2.4fr)", cell: (d) => <DoctorCell row={d} /> },
    { key: "available", head: t("utilisation.available"), cell: (d) => h(d.available_minutes) },
    { key: "booked", head: t("utilisation.booked"), cell: (d) => h(d.booked_minutes) },
    { key: "util", head: t("utilisation.util"), width: "minmax(0,1.3fr)", cell: (d) => badge(d.pct) },
    { key: "idle", head: t("utilisation.idle"), cell: (d) => n(d.idle_slots) },
    { key: "overtime", head: t("utilisation.overtime"), cell: (d) => <span className={cn(d.overtime_minutes > 240 && "text-destructive")}>{h(d.overtime_minutes)}</span> },
  ]
  const bars = g.by_doctor.flatMap((d) => (d.pct === null ? [] : [{ key: String(d.id), label: name(d.name_en, d.name_ar), value: `${d.pct}%`, amount: d.pct, color: UTIL_BAR[utilTone(d.pct)] }])).slice(0, BARS)
  return (
    <>
      <Kpis items={kpis} />
      <Grid2>
        <ReportCard title={t("utilisation.byDoctor")} description={t("utilisation.byDoctorSub")} onRefresh={onRefresh}>
          {bars.length > 0 ? <HBars rows={bars} vmax={100} /> : <NoRows />}
        </ReportCard>
        <ReportCard title={t("utilisation.busy")} description={t("utilisation.busySub")} onRefresh={onRefresh}>
          <Heatmap levels={g.heat.map((row) => row.map((c) => c.level))} />
        </ReportCard>
      </Grid2>
      <ReportCard title={t("utilisation.hours")} description={range} onRefresh={onRefresh}>
        <ReportTable
          rows={g.by_doctor}
          columns={cols}
          rowKey={(d) => String(d.id)}
          item={(d) => <Item title={name(d.name_en, d.name_ar)} sub={t("utilisation.item", { booked: hoursOf(d.booked_minutes), available: hoursOf(d.available_minutes), idle: d.idle_slots })} end={badge(d.pct)} />}
        />
      </ReportCard>
    </>
  )
}

/* ================================================================== 4 · waiting time */

function WaitingBody({ figures: g, range, onRefresh }: BodyProps<"waiting-time">) {
  const t = useTranslations("appointments.reports")
  const na = useNotAvailable()
  const name = useName()
  const n = useInt()
  const { average, median, over_30: over, longest } = g.kpis
  const min = (v: number | null) => (v === null ? "—" : t("min", { n: v }))
  const change = (now: number | null, before: number | null) => {
    const d = signedDiff(now, before)
    return d === undefined ? undefined : t("min", { n: d })
  }
  const clinic = (c: ApiAppointmentReportName) => name(c.name_en, c.name_ar)
  const kpis: Kpi[] = [
    { icon: "timer-1", label: t("waiting.kAvg"), value: min(average.now), delta: change(average.now, average.before), tone: trend(average.now, average.before, "down"), caption: t("vsPrev") },
    { icon: "activity", label: t("waiting.kMedian"), value: min(median.now), delta: change(median.now, median.before), tone: "info", caption: t("vsPrev") },
    { icon: "warning-2", tile: "warning", label: t("waiting.kOver"), value: percent(over.pct), delta: n(over.count), tone: "warning", caption: t("waiting.kOverCap") },
    { icon: "danger", tile: "destructive", label: t("waiting.kLongestPeriod"), value: min(longest?.minutes ?? null), ...(longest && { delta: clinic(longest.clinic), tone: "destructive" as const, caption: t("waiting.kLongestCap") }) },
  ]
  const badge = (m: number) => <StatusBadge tone={m > 45 ? "destructive" : "warning"}>{t("min", { n: m })}</StatusBadge>
  const cols: Column<ApiAppointmentLongWait>[] = [
    { key: "patient", head: t("col.patient"), width: "minmax(0,1.6fr)", cell: (w) => name(w.name_en, w.name_ar) },
    { key: "doctor", head: t("col.doctor"), width: "minmax(0,1.5fr)", cell: (w) => name(w.doctor_en, w.doctor_ar) },
    { key: "in", head: t("waiting.checkedIn"), width: "minmax(0,0.9fr)", cell: (w) => <span className="tabular-nums">{riyadhTime(w.checked_in_at)}</span> },
    { key: "called", head: t("waiting.calledIn"), width: "minmax(0,0.9fr)", cell: (w) => <span className="tabular-nums">{riyadhTime(w.called_in_at)}</span> },
    { key: "wait", head: t("waiting.wait"), width: "minmax(0,0.9fr)", cell: (w) => badge(w.minutes) },
    { key: "reason", head: t("waiting.reasonCol"), width: "minmax(0,1.7fr)", cell: () => <span className="text-xs text-muted-foreground">{na}</span> },
  ]
  const hours = g.by_hour.map((x) => x.minutes ?? 0)
  const axis = axisOf(hours, 20)
  const bars = g.by_doctor.slice(0, BARS)
  return (
    <>
      <Kpis items={kpis} />
      <Grid2>
        <ReportCard title={t("waiting.byHour")} description={t("waiting.byHourSub")} onRefresh={onRefresh}>
          <VBars values={hours} labels={g.by_hour.map((x) => String(x.hour).padStart(2, "0"))} vmax={axis.vmax} ticks={axis.ticks} highlight={peak(hours) ?? -1} height={140} ariaLabel={t("waiting.byHour")} />
        </ReportCard>
        <ReportCard title={t("waiting.byDoctor")} description={t("waiting.byDoctorSub")} onRefresh={onRefresh}>
          {bars.length > 0 ? (
            <HBars
              rows={bars.map((d) => ({ key: String(d.id), label: name(d.name_en, d.name_ar), value: t("min", { n: d.minutes }), amount: d.minutes, color: d.minutes > 15 ? "bg-warning" : "bg-chart-1" }))}
              vmax={Math.max(25, ...bars.map((d) => d.minutes))}
            />
          ) : (
            <NoRows />
          )}
        </ReportCard>
      </Grid2>
      <ReportCard title={t("waiting.longest")} description={t("waiting.longestSubPeriod", { range })} onRefresh={onRefresh}>
        <ReportTable
          rows={g.longest}
          columns={cols}
          rowKey={(w) => String(w.visit_id)}
          item={(w) => <Item title={name(w.name_en, w.name_ar)} sub={`${riyadhTime(w.checked_in_at)} → ${riyadhTime(w.called_in_at)} · ${t("waiting.reasonCol")}: ${na}`} end={badge(w.minutes)} />}
        />
      </ReportCard>
    </>
  )
}

/* ================================================================== 5 · booking channels & lead time */

const BUCKETS: ApiAppointmentLeadBucket[] = ["same", "one", "two", "four", "eight", "fifteen"]

/** The channel of a booking is not recorded yet, so only the lead time has figures; the rest says so. */
function ChannelsBody({ figures: g, onRefresh }: BodyProps<"channels">) {
  const t = useTranslations("appointments.reports")
  const na = useNotAvailable()
  const n = useInt()
  const { average_days: avg, same_day_pct: same } = g.lead
  const kpis: Kpi[] = [
    { icon: "global", label: t("channels.channel.online"), value: "—", caption: na },
    { icon: "call", label: t("channels.channel.phone"), value: "—", caption: na },
    { icon: "profile-2user", tile: "warning", label: t("channels.channel.walkIn"), value: "—", caption: na },
    { icon: "calendar-2", label: t("channels.kLead"), value: avg === null ? "—" : t("days", { n: avg }), ...(same !== null && { delta: `${same}%`, tone: "info" as const, caption: t("channels.kLeadCap") }) },
  ]
  const values = BUCKETS.map((k) => g.buckets[k] ?? 0)
  const axis = axisOf(values, 28)
  const bars = (short: boolean) => (
    <VBars
      values={values}
      labels={BUCKETS.map((k) => (short ? t(`channels.bucketShort.${k}`) : t(`channels.bucket.${k}`)))}
      vmax={axis.vmax}
      ticks={axis.ticks}
      tick={(v) => `${v}%`}
      highlight={peak(values) ?? -1}
      height={130}
      ariaLabel={t("channels.lead")}
    />
  )
  return (
    <>
      <Kpis items={kpis} />
      <Grid2>
        <ReportCard title={t("channels.donut")} description={t("channels.donutSub", { n: n(g.appointments) })} onRefresh={onRefresh}>
          <EmptyState icon="global" title={na} />
        </ReportCard>
        <ReportCard title={t("channels.lead")} description={t("channels.leadSub", { avg: avg === null ? "—" : String(avg) })} onRefresh={onRefresh}>
          <div className="@max-[30rem]/rpt:hidden">{bars(false)}</div>
          <div className="@min-[30rem]/rpt:hidden">{bars(true)}</div>
        </ReportCard>
      </Grid2>
      <ReportCard title={t("channels.byChannel")} description={t("channels.byChannelSub")} onRefresh={onRefresh}>
        <EmptyState icon="global" title={na} />
      </ReportCard>
    </>
  )
}

/* ================================================================== 6 · reminders */

/** No SMS or WhatsApp service is connected: every figure says so, and no count is made up. */
function RemindersBody({ range, onRefresh }: BodyProps<"reminders">) {
  const t = useTranslations("appointments.reports")
  const off = useTranslations("common.availability")("thirdParty")
  const kpi = (icon: IconName, key: "kSent" | "kConfirmed" | "kNoShow" | "kCost", tile?: Kpi["tile"]): Kpi => ({ icon, tile, label: t(`reminders.${key}`), value: "—", caption: off })
  return (
    <>
      <Kpis items={[kpi("sms", "kSent"), kpi("tick-circle", "kConfirmed", "success"), kpi("close-circle", "kNoShow", "destructive"), kpi("money-remove", "kCost")]} />
      <Grid2>
        <ReportCard title={t("reminders.rate")} description={t("reminders.rateSub")} onRefresh={onRefresh}>
          <EmptyState icon="sms" title={off} />
        </ReportCard>
        <ReportCard title={t("reminders.funnel")} description={range} onRefresh={onRefresh}>
          <EmptyState icon="sms" title={off} />
        </ReportCard>
      </Grid2>
      <ReportCard title={t("reminders.byChannel")} description={t("reminders.byChannelSub")} onRefresh={onRefresh}>
        <EmptyState icon="sms" title={off} />
      </ReportCard>
    </>
  )
}
