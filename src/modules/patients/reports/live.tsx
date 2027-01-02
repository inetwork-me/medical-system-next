"use client"

import * as React from "react"
import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError } from "@/lib/api"
import { can } from "@/lib/permissions"
import {
  dismissPatientDuplicate,
  exportPatientReport,
  getPatientReport,
  undoPatientDuplicate,
  type ApiDuplicateFile,
  type ApiDuplicateGroup,
  type ApiMissingField,
  type ApiPatientReportData,
  type ApiPatientReportKey,
  type ApiPerson,
  type ApiReportFilters,
  type ApiReportPeriod,
} from "@/lib/api/patients-reports"
import { stamp } from "@/lib/export/files"
import { bareMrn } from "@/lib/mrn"
import { patientHref } from "@/modules/patients/href"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { NoAccessCard } from "@/components/shell/permissions"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useText } from "../profile/use-patient"
import { ReportCard, ReportFilters, Kpis, HBars, VBars, Donut, ReportTable, ReportShell, useDuration, type Column, type Kpi, type SelectSpec, type Csv } from "./parts"

type Data<K extends ApiPatientReportKey> = ApiPatientReportData[K]

/* ================================================================== data hook */

type Load<K extends ApiPatientReportKey> = { data: Data<K> | null; loading: boolean; failed: boolean; forbidden: boolean }

/** One report from the API. The last answer stays on screen while the next one loads, so a filter change never blanks the page. */
function useReportData<K extends ApiPatientReportKey>(report: K, filters: ApiReportFilters): Load<K> & { retry: () => void } {
  const [state, setState] = React.useState<Load<K>>({ data: null, loading: true, failed: false, forbidden: false })
  const [tick, setTick] = React.useState(0)
  const key = JSON.stringify(filters)

  React.useEffect(() => {
    const ctl = new AbortController()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- back to loading when the request changes
    setState((s) => ({ ...s, loading: true, failed: false }))
    getPatientReport(report, JSON.parse(key) as ApiReportFilters, ctl.signal)
      .then((res) => setState({ data: res.data, loading: false, failed: false, forbidden: false }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        setState((s) => ({ data: null, loading: false, failed: true, forbidden: e instanceof ApiError && e.status === 403 ? true : s.forbidden }))
      })
    return () => ctl.abort()
  }, [report, key, tick])

  return { ...state, retry: () => setTick((n) => n + 1) }
}

/* ================================================================== small helpers */

const sa = (iso: string | null) => {
  if (!iso) return null
  const d = new Date(Date.parse(iso) + 3 * 3600_000)
  return { ymd: d.toISOString().slice(0, 10), hm: d.toISOString().slice(11, 16) }
}

function useWhen() {
  const dates = useDates()
  return (iso: string | null) => {
    const s = sa(iso)
    return s ? `${dates.dayMonth(s.ymd)} · ${s.hm}` : "—"
  }
}

function useName() {
  const { b } = useText()
  return (x: { name_en: string; name_ar: string }) => b({ en: x.name_en, ar: x.name_ar })
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("")

const signed = (v: number, text: string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${text}`

function usePercentDelta() {
  const format = useFormatter()
  return (v: number | null) => (v === null ? undefined : signed(v, format.number(Math.abs(v), { maximumFractionDigits: 0 }) + "%"))
}

function useNotAvailable() {
  return useTranslations("common.availability")("notAvailable")
}

function Failed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("patients.reports")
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

/* ================================================================== the shell, filters and pager of every report */

type Sel = { period: ApiReportPeriod; branch: string; staff: string; doctor: string; clinic: string; chip: string; page: number }
const FRESH: Sel = { period: "all", branch: "all", staff: "all", doctor: "all", clinic: "all", chip: "all", page: 1 }

const num = (v: string) => (v === "all" ? null : Number(v))

/** The filters the API takes for one report, from the screen's selections. */
function toFilters(report: ApiPatientReportKey, s: Sel): ApiReportFilters {
  const f: ApiReportFilters = { page: s.page }
  if (s.chip !== "all") f.chip = s.chip
  if (report === "activity" || report === "registrations" || report === "visits") f.period = s.period
  if (report === "registrations" || report === "duplicates" || report === "incomplete") f.branch = num(s.branch)
  if (report === "activity" || report === "registrations" || report === "incomplete") f.staff = num(s.staff)
  if (report === "visits") {
    f.doctor = num(s.doctor)
    f.clinic = num(s.clinic)
  }
  if (report === "stay") f.dept = num(s.clinic)
  return f
}

function useSel() {
  const [sel, setSel] = React.useState<Sel>(FRESH)
  const set = (patch: Partial<Sel>) => setSel((s) => ({ ...s, page: 1, ...patch }))
  return { sel, set, page: (page: number) => setSel((s) => ({ ...s, page })) }
}

function useSelects(report: ApiPatientReportKey, data: Data<ApiPatientReportKey> | null, sel: Sel, set: (p: Partial<Sel>) => void): SelectSpec[] {
  const t = useTranslations("patients.reports")
  const dates = useDates()
  const name = useName()
  const o = data?.options
  const out: SelectSpec[] = []
  if (report === "activity" || report === "registrations" || report === "visits") {
    out.push({
      value: sel.period,
      onChange: (v) => set({ period: v as ApiReportPeriod }),
      label: t("period.label"),
      width: "md:w-45",
      options: [
        { value: "all", label: t("period.all", { range: data ? dates.dayRange(data.range.from, data.range.to) : "" }) },
        { value: "last7", label: t("period.last7") },
      ],
    })
  }
  if (report === "stay") {
    out.push({ value: "today", onChange: () => {}, label: t("period.label"), width: "md:w-50", options: [{ value: "today", label: t("period.today", { date: data ? dates.short(data.range.to) : "" }) }] })
  }
  if ((report === "registrations" || report === "duplicates" || report === "incomplete") && o?.branches && o.branches.length > 0) {
    out.push({ value: sel.branch, onChange: (v) => set({ branch: v }), label: t("allBranches"), options: [{ value: "all", label: t("allBranches") }, ...o.branches.map((x) => ({ value: String(x.id), label: name(x) }))] })
  }
  if ((report === "activity" || report === "registrations" || report === "incomplete") && o?.staff) {
    out.push({ value: sel.staff, onChange: (v) => set({ staff: v }), label: t("allStaff"), options: [{ value: "all", label: t("allStaff") }, ...o.staff.map((x) => ({ value: String(x.id), label: x.name }))] })
  }
  if (report === "visits") {
    out.push({ value: sel.doctor, onChange: (v) => set({ doctor: v }), label: t("allDoctors"), options: [{ value: "all", label: t("allDoctors") }, ...(o?.doctors ?? []).map((x) => ({ value: String(x.id), label: name(x) }))] })
    out.push({ value: sel.clinic, onChange: (v) => set({ clinic: v }), label: t("allClinics"), options: [{ value: "all", label: t("allClinics") }, ...(o?.clinics ?? []).map((x) => ({ value: String(x.id), label: name(x) }))] })
  }
  if (report === "stay") {
    out.push({ value: sel.clinic, onChange: (v) => set({ clinic: v }), label: t("allDepartments"), width: "md:w-42", options: [{ value: "all", label: t("allDepartments") }, ...(o?.clinics ?? []).map((x) => ({ value: String(x.id), label: name(x) }))] })
  }
  return out
}

/** Chips with the API's counts. A chip with no data behind it stays, switched off, and says so. */
function LiveChips({ items, value, onChange }: { items: { key: string; label: string; count?: number; off?: boolean }[]; value: string; onChange: (k: string) => void }) {
  const format = useFormatter()
  const na = useNotAvailable()
  return (
    <>
      {items.map((c) => (
        <FilterChip
          key={c.key}
          selected={value === c.key}
          count={c.off || c.count === undefined ? undefined : format.number(c.count, "integer")}
          disabled={c.off}
          title={c.off ? na : undefined}
          aria-label={c.off ? `${c.label} · ${na}` : undefined}
          className={c.off ? "cursor-not-allowed opacity-60" : undefined}
          onClick={() => !c.off && onChange(c.key)}
        >
          {c.label}
        </FilterChip>
      ))}
    </>
  )
}

function RowsPager({ meta, onPage }: { meta: { page: number; per_page: number; total: number; last_page: number }; onPage: (p: number) => void }) {
  const t = useTranslations("common.pagination")
  const format = useFormatter()
  if (meta.last_page <= 1) return null
  const from = (meta.page - 1) * meta.per_page + 1
  const to = Math.min(meta.total, meta.page * meta.per_page)
  return <Pagination page={meta.page} pageCount={meta.last_page} onPage={onPage} info={t("showing", { from, to, total: format.number(meta.total, "integer") })} />
}

/** The CSV of the rows the export returns, per report (the screen builds it, as every export of the module does). */
function useCsv() {
  const t = useTranslations("patients.reports")
  const when = useWhen()
  const name = useName()
  const dates = useDates()
  const b = useText().b
  const na = useNotAvailable()
  const person = (p: ApiPerson) => name(p)
  return (report: ApiPatientReportKey, rows: Data<ApiPatientReportKey>["rows"]): Csv => {
    switch (report) {
      case "activity":
        return {
          name: "patient-activity",
          head: ["When", "Staff", "Action", "Patient", "MRN", "Change", "Branch"],
          rows: (rows as Data<"activity">["rows"]).map((r) => [when(r.at), r.staff?.name ?? "—", t(`action.${r.kind}`), person(r.patient), r.patient.mrn, t(`live.change.${r.change.event}` as never), r.branch_id]),
        }
      case "registrations":
        return {
          name: "registrations",
          head: ["Registered", "Patient", "MRN", "Branch", "Registered by", "Source", "Profile"],
          rows: (rows as Data<"registrations">["rows"]).map((r) => [when(r.at), person(r.patient), r.patient.mrn, r.branch_id, r.staff?.name ?? "—", na, t(`status.${r.complete ? "complete" : "incomplete"}`)]),
        }
      case "stay":
        return {
          name: "length-of-stay",
          head: ["Patient", "MRN", "Department", "Check-in", "Exit", "Minutes", "Staff on duty"],
          rows: (rows as Data<"stay">["rows"]).map((r) => [person(r.patient), r.patient.mrn, name(r.clinic), sa(r.in)?.hm ?? "—", sa(r.out)?.hm ?? "—", r.minutes, r.doctor ? name(r.doctor) : "—"]),
        }
      case "visits":
        return {
          name: "patient-visits",
          head: ["When", "Patient", "MRN", "Doctor", "Clinic", "Booking", "Status", "Amount (SAR)"],
          rows: (rows as Data<"visits">["rows"]).map((r) => [when(r.at), person(r.patient), r.patient.mrn, name(r.doctor), name(r.clinic), r.booking ? t(`source.${r.booking}`) : "—", t(`status.${r.status}`), r.amount ?? ""]),
        }
      case "duplicates":
        return {
          name: "duplicate-patients",
          head: ["Confidence", "Reason", "Keep MRN", "Keep name", "Merge MRN", "Merge name"],
          rows: (rows as Data<"duplicates">["rows"]).map((g) => [g.high ? "High" : "Medium", g.reasons.map((x) => t(`duplicates.reason.${x}`)).join(" | "), g.keep.mrn, b({ en: g.keep.name_en, ar: g.keep.name_ar }), g.drop.mrn, b({ en: g.drop.name_en, ar: g.drop.name_ar })]),
        }
      case "incomplete":
        return {
          name: "incomplete-records",
          head: ["Patient", "MRN", "Missing", "Completeness", "Last visit", "Registered by"],
          rows: (rows as Data<"incomplete">["rows"]).map((r) => [person(r.patient), r.patient.mrn, r.missing.map((f) => t(`incomplete.field.${f}`)).join(" | "), `${Math.round((r.completeness.complete / r.completeness.total) * 100)}%`, r.last_visit_at ? dates.short(r.last_visit_at) : "—", r.staff?.name ?? "—"]),
        }
    }
  }
}

/** Title, tabs, Print and Export (CSV of the filtered rows, from the export endpoint) around one report. */
function LiveShell<K extends ApiPatientReportKey>({ report, filters, kpis, children, exportFilters }: { report: K; filters?: React.ReactNode; kpis?: React.ReactNode; children: React.ReactNode; exportFilters: ApiReportFilters }) {
  const t = useTranslations("patients.reports")
  const csvOf = useCsv()
  const [busy, setBusy] = React.useState(false)
  const allowed = can("patients", "export")

  const run = async () => {
    setBusy(true)
    try {
      const res = await exportPatientReport(report, exportFilters)
      const { name, head, rows } = csvOf(report, res.data as Data<ApiPatientReportKey>["rows"])
      const lines = [head, ...rows].map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(","))
      const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })
      const a = document.createElement("a")
      a.href = URL.createObjectURL(blob)
      a.download = `${name}-${stamp()}.csv`
      a.click()
      URL.revokeObjectURL(a.href)
      toast.success(t("exported"), { description: t("exportedText", { count: rows.length }) })
    } catch (e) {
      toast.error(t("live.exportFailed"), { description: e instanceof ApiError && e.status === 422 ? t("live.exportTooLarge") : t("loadFailedText"), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }

  return (
    <ReportShell report={report} filters={filters} kpis={kpis} csv={() => ({ name: report, head: [], rows: [] })} live={{ exportAllowed: allowed, exporting: busy, onExport: () => void run() }}>
      {children}
    </ReportShell>
  )
}

/* ================================================================== entry */

export function LiveReportBody({ report }: { report: ApiPatientReportKey }) {
  if (!can("reports", "view") || !can("patients", "view")) return <NoAccessCard module="reports" action="view" />
  switch (report) {
    case "activity":
      return <ActivityLive />
    case "registrations":
      return <RegistrationsLive />
    case "stay":
      return <StayLive />
    case "visits":
      return <VisitsLive />
    case "duplicates":
      return <DuplicatesLive />
    case "incomplete":
      return <IncompleteLive />
  }
}

/** The common frame: loading, failed, forbidden, then the body for the data. */
function Frame<K extends ApiPatientReportKey>({
  report,
  load,
  sel,
  set,
  chips,
  kpis,
  children,
}: {
  report: K
  load: Load<K> & { retry: () => void }
  sel: Sel
  set: (p: Partial<Sel>) => void
  chips?: (data: Data<K>) => React.ReactNode
  kpis?: (data: Data<K>) => Kpi[]
  children: (data: Data<K>) => React.ReactNode
}) {
  const selects = useSelects(report, load.data, sel, set)
  const filters = toFilters(report, sel)
  const { data } = load
  return (
    <LiveShell
      report={report}
      exportFilters={{ ...filters, page: undefined }}
      filters={
        <ReportFilters
          selects={selects}
          chips={data && chips ? chips(data) : undefined}
        />
      }
      kpis={data && kpis ? <Kpis items={kpis(data)} /> : undefined}
    >
      {load.forbidden ? (
        <NoAccessCard module="reports" action="view" />
      ) : load.failed ? (
        <Failed onRetry={load.retry} />
      ) : !data ? (
        <Skeleton />
      ) : (
        <div className={cn("flex flex-col gap-4 transition-opacity md:gap-6", load.loading && "opacity-60")} aria-busy={load.loading}>
          {children(data)}
        </div>
      )}
    </LiveShell>
  )
}

function PatientLink({ p, avatar = true }: { p: ApiPerson; avatar?: boolean }) {
  const name = useName()
  const n = name(p)
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {avatar && (
        <Avatar size="sm">
          <AvatarFallback>{initials(p.name_en)}</AvatarFallback>
        </Avatar>
      )}
      <div className="flex min-w-0 flex-col">
        <Link href={patientHref(String(p.id))} className={cn("truncate hover:underline", avatar && "font-medium")}>
          {n}
        </Link>
        <bdi dir="ltr" className="text-xs text-muted-foreground tabular-nums rtl:text-right">
          MRN {bareMrn(p.mrn)}
        </bdi>
      </div>
    </div>
  )
}

function StaffAvatar({ name }: { name: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Avatar size="sm">
        <AvatarFallback>{name ? initials(name) : "—"}</AvatarFallback>
      </Avatar>
      <span className="truncate">{name ?? "—"}</span>
    </div>
  )
}

function useBranchName(options: Data<ApiPatientReportKey>["options"]) {
  const name = useName()
  return (id: number) => {
    const found = options.branches?.find((x) => x.id === id)
    return found ? name(found) : "—"
  }
}

/* ================================================================== 1 · activity */

const ACTION_TONE: Record<Data<"activity">["rows"][number]["kind"], StatusTone> = { added: "success", edited: "info", deleted: "destructive", merged: "neutral", banned: "warning" }

function ActivityLive() {
  const t = useTranslations("patients.reports")
  const when = useWhen()
  const { sel, set, page } = useSel()
  const load = useReportData("activity", toFilters("activity", sel))
  const kinds = ["added", "edited", "deleted", "merged", "banned"] as const
  const changeText = (e: string) => t(`live.change.${e}` as never)
  return (
    <Frame
      report="activity"
      load={load}
      sel={sel}
      set={set}
      chips={(d) => <LiveChips value={sel.chip} onChange={(k) => set({ chip: k })} items={[{ key: "all", label: t("activity.chips.all"), count: d.chips.all }, ...kinds.map((k) => ({ key: k, label: t(`activity.chips.${k}`), count: d.chips[k] }))]} />}
    >
      {(d) => (
        <section className="@container/rpt flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 lg:p-6">
          <ReportTable
            rows={d.rows}
            pageSize={50}
            rowKey={(r) => String(r.id)}
            columns={[
              { key: "when", head: t("col.when"), width: "7.5rem", cell: (r) => <span className="tabular-nums">{when(r.at)}</span> },
              { key: "staff", head: t("col.staff"), width: "minmax(0,1.1fr)", cell: (r) => <StaffAvatar name={r.staff?.name ?? null} /> },
              { key: "action", head: t("col.action"), width: "6rem", cell: (r) => <StatusBadge tone={ACTION_TONE[r.kind]}>{t(`action.${r.kind}`)}</StatusBadge> },
              { key: "patient", head: t("col.patient"), width: "minmax(0,1.1fr)", cell: (r) => <PatientLink p={r.patient} avatar={false} /> },
              { key: "change", head: t("col.change"), width: "minmax(0,1.4fr)", cell: (r) => <span className="text-xs">{changeText(r.change.event)}</span> },
              { key: "branch", head: t("col.branch"), width: "5rem", cell: (r) => <BranchCell id={r.branch_id} options={d.options} /> },
            ]}
            item={(r) => (
              <div className="flex items-start gap-3">
                <Avatar size="sm">
                  <AvatarFallback>{r.staff ? initials(r.staff.name) : "—"}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.staff?.name ?? "—"}</span>
                    <StatusBadge tone={ACTION_TONE[r.kind]}>{t(`action.${r.kind}`)}</StatusBadge>
                  </div>
                  <PatientText p={r.patient} />
                  <span className="text-xs text-muted-foreground">{changeText(r.change.event)}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{when(r.at)}</span>
                </div>
              </div>
            )}
          />
          <RowsPager meta={d.meta} onPage={page} />
        </section>
      )}
    </Frame>
  )
}

function BranchCell({ id, options }: { id: number; options: Data<ApiPatientReportKey>["options"] }) {
  const branchName = useBranchName(options)
  return <span className="text-muted-foreground">{branchName(id)}</span>
}

function PatientText({ p }: { p: ApiPerson }) {
  const name = useName()
  return (
    <span className="text-xs">
      {name(p)} · <bdi dir="ltr">MRN {bareMrn(p.mrn)}</bdi>
    </span>
  )
}

/* ================================================================== 2 · registrations */

function RegistrationsLive() {
  const t = useTranslations("patients.reports")
  const format = useFormatter()
  const dates = useDates()
  const { n } = useText()
  const when = useWhen()
  const name = useName()
  const na = useNotAvailable()
  const pct = usePercentDelta()
  const { sel, set, page } = useSel()
  const load = useReportData("registrations", toFilters("registrations", sel))
  const sources = ["walkin", "online", "referral", "insurance"] as const
  return (
    <Frame
      report="registrations"
      load={load}
      sel={sel}
      set={set}
      chips={() => <LiveChips value="all" onChange={() => {}} items={[{ key: "all", label: t("registrations.chips.all"), count: load.data?.meta.total }, ...sources.map((s) => ({ key: s, label: t(`registrations.chips.${s}`), off: true }))]} />}
      kpis={(d) => [
        { icon: "user-add", label: t("registrations.kpi.new"), value: n(d.kpis.new.value), delta: pct(d.kpis.new.change_percent), caption: d.kpis.new.change_percent === null ? undefined : t("registrations.kpi.newCap") },
        { icon: "calendar-2", tile: "info", label: t("registrations.kpi.avg"), value: format.number(d.kpis.average.value, { maximumFractionDigits: 1 }), tone: "info", caption: t("registrations.kpi.avgCap") },
        { icon: "chart-2", label: t("registrations.kpi.busiest"), value: d.kpis.busiest ? dates.dayMonth(d.kpis.busiest.date) : "—", delta: d.kpis.busiest ? n(d.kpis.busiest.value) : undefined, tone: "info", caption: t("registrations.kpi.busiestCap") },
        { icon: "warning-2", tile: "warning", label: t("registrations.kpi.incomplete"), value: n(d.kpis.incomplete.value), delta: `${format.number(d.kpis.incomplete.percent, { maximumFractionDigits: 0 })}%`, tone: "warning", caption: t("registrations.kpi.incompleteCap") },
      ]}
    >
      {(d) => {
        const values = d.chart.per_day.map((x) => x.value)
        const max = Math.max(0, ...values)
        return (
          <>
            <ReportCard title={t("registrations.chart")} description={t("registrations.chartDesc", { period: t(`period.${d.period}`, { range: dates.dayRange(d.range.from, d.range.to) }), branch: (() => { const hit = d.options.branches?.find((x) => String(x.id) === sel.branch); return hit ? name(hit) : t("allBranches") })() })}>
              <VBars
                values={values}
                labels={d.chart.per_day.map((x) => String(Number(x.date.slice(8))))}
                vmax={Math.max(10, Math.ceil(max / 10) * 10)}
                highlight={max > 0 ? values.indexOf(max) : undefined}
                ariaLabel={d.chart.per_day.map((x) => `${dates.dayMonth(x.date)}: ${x.value}`).join(", ")}
              />
            </ReportCard>
            <ReportCard title={t("registrations.table")} description={t("registrations.tableDesc", { count: d.meta.total })}>
              <ReportTable
                rows={d.rows}
                pageSize={50}
                rowKey={(r) => String(r.id)}
                columns={[
                  { key: "when", head: t("col.registered"), width: "8rem", cell: (r) => <span className="tabular-nums">{when(r.at)}</span> },
                  { key: "patient", head: t("col.patient"), cell: (r) => <PatientLink p={r.patient} /> },
                  { key: "branch", head: t("col.branch"), width: "6.5rem", cell: (r) => <BranchCell id={r.branch_id} options={d.options} /> },
                  { key: "by", head: t("col.registeredBy"), width: "minmax(0,0.9fr)", cell: (r) => <StaffAvatar name={r.staff?.name ?? null} /> },
                  { key: "source", head: t("col.source"), width: "6.5rem", cell: () => <span className="text-xs text-muted-foreground">{na}</span> },
                  { key: "profile", head: t("col.profile"), width: "7rem", cell: (r) => <StatusBadge tone={r.complete ? "success" : "warning"}>{t(`status.${r.complete ? "complete" : "incomplete"}`)}</StatusBadge> },
                ]}
                item={(r) => (
                  <div className="flex items-start gap-3">
                    <Avatar size="sm">
                      <AvatarFallback>{initials(r.patient.name_en)}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <PatientTitle p={r.patient} />
                        <StatusBadge tone={r.complete ? "success" : "warning"}>{t(`status.${r.complete ? "complete" : "incomplete"}`)}</StatusBadge>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        <bdi dir="ltr">MRN {bareMrn(r.patient.mrn)}</bdi> · <BranchName id={r.branch_id} options={d.options} />
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {when(r.at)} · {r.staff ? t("by", { name: r.staff.name }) : "—"}
                      </span>
                    </div>
                  </div>
                )}
              />
              <RowsPager meta={d.meta} onPage={page} />
            </ReportCard>
          </>
        )
      }}
    </Frame>
  )
}

function BranchName({ id, options }: { id: number; options: Data<ApiPatientReportKey>["options"] }) {
  const branchName = useBranchName(options)
  return <>{branchName(id)}</>
}

function PatientTitle({ p }: { p: ApiPerson }) {
  const name = useName()
  return (
    <Link href={patientHref(String(p.id))} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
      {name(p)}
    </Link>
  )
}

/* ================================================================== 3 · stay */

const STEP_COLOR = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"]

function Duration({ minutes, stacked }: { minutes: number; stacked?: boolean }) {
  const t = useTranslations("patients.reports")
  const dur = useDuration()
  const over = minutes > 120
  return (
    <div className={cn("flex gap-2", stacked ? "flex-col items-end gap-1" : "flex-wrap items-center")}>
      <span className={cn("font-medium tabular-nums", over && "text-destructive")}>{dur(minutes)}</span>
      {over && <StatusBadge tone="warning">{t("status.overTarget")}</StatusBadge>}
    </div>
  )
}

function StayLive() {
  const t = useTranslations("patients.reports")
  const ts = useTranslations("patients.reports.live.steps")
  const format = useFormatter()
  const { n } = useText()
  const dur = useDuration()
  const name = useName()
  const na = useNotAvailable()
  const { sel, set, page } = useSel()
  const load = useReportData("stay", toFilters("stay", sel))
  const deltaMinutes = (v: number | null) => (v === null ? undefined : signed(v, dur(Math.abs(v))))
  return (
    <Frame
      report="stay"
      load={load}
      sel={sel}
      set={set}
      chips={(d) => (
        <LiveChips
          value={sel.chip}
          onChange={(k) => set({ chip: k })}
          items={[
            { key: "all", label: t("stay.chips.all"), count: d.chips.all },
            { key: "emergency", label: t("stay.chips.emergency"), off: true },
            { key: "outpatient", label: t("stay.chips.outpatient"), count: d.chips.outpatient },
            { key: "over", label: t("stay.chips.over"), count: d.chips.over },
          ]}
        />
      )}
      kpis={(d) => [
        { icon: "clock", label: t("stay.kpi.avg"), value: d.kpis.average.minutes === null ? "—" : dur(d.kpis.average.minutes), delta: deltaMinutes(d.kpis.average.change_minutes), caption: d.kpis.average.change_minutes === null ? undefined : t("stay.kpi.avgCap") },
        { icon: "activity", tile: "info", label: t("stay.kpi.median"), value: d.kpis.median.minutes === null ? "—" : dur(d.kpis.median.minutes), tone: "info" },
        { icon: "danger", tile: "destructive", label: t("stay.kpi.longest"), value: d.kpis.longest ? dur(d.kpis.longest.minutes) : "—", delta: d.kpis.longest ? (d.chart.by_clinic.find((c) => c.id === d.kpis.longest?.clinic_id) ? name(d.chart.by_clinic.find((c) => c.id === d.kpis.longest?.clinic_id)!) : undefined) : undefined, tone: "destructive", caption: d.kpis.longest ? name(d.kpis.longest.patient) : undefined },
        { icon: "warning-2", tile: "warning", label: t("stay.kpi.over"), value: `${format.number(d.kpis.over.percent, { maximumFractionDigits: 0 })}%`, delta: n(d.kpis.over.count), tone: "warning", caption: t("stay.kpi.overCap") },
      ]}
    >
      {(d) => {
        const steps = d.chart.steps
        const known = steps.filter((s) => s.minutes !== null)
        const splitTotal = known.reduce((s, x) => s + (x.minutes ?? 0), 0) || 1
        const vmax = Math.max(180, ...d.chart.by_clinic.map((c) => c.average))
        return (
          <>
            <div className="grid items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <ReportCard title={t("stay.byDept")} description={t("stay.byDeptDesc")}>
                {d.chart.by_clinic.length === 0 ? (
                  <EmptyState icon="search-normal-1" title={t("noRows")} description={t("noRowsText")} />
                ) : (
                  <HBars vmax={vmax} rows={d.chart.by_clinic.map((c) => ({ key: String(c.id), label: name(c), value: dur(c.average), amount: c.average, color: c.average > d.chart.target ? "bg-warning" : "bg-chart-1" }))} />
                )}
              </ReportCard>
              <ReportCard title={t("stay.split")} description={t("stay.splitDesc", { time: d.kpis.average.minutes === null ? "—" : dur(d.kpis.average.minutes) })}>
                <div className="flex flex-col gap-3">
                  <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                    {steps.map((s, i) =>
                      s.minutes === null ? null : <span key={s.step} className="h-full" style={{ width: `${(s.minutes / splitTotal) * 100}%`, background: `var(--${STEP_COLOR[i]})` }} />
                    )}
                  </div>
                  <ul className="flex flex-col gap-2.5">
                    {steps.map((s, i) => (
                      <li key={s.step} className="flex items-center gap-2 text-sm">
                        <span className="size-2 shrink-0 rounded-[2px]" style={{ background: `var(--${STEP_COLOR[i]})` }} />
                        <span className="flex-1">{ts(s.step)}</span>
                        {s.minutes === null ? <span className="text-xs text-muted-foreground">{na}</span> : <span className="font-medium tabular-nums">{dur(s.minutes)}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              </ReportCard>
            </div>
            <ReportCard title={t("stay.table")} description={t("stay.tableDesc", { count: d.meta.total })}>
              <ReportTable
                rows={d.rows}
                pageSize={50}
                rowKey={(r) => String(r.id)}
                columns={[
                  { key: "patient", head: t("col.patient"), cell: (r) => <PatientLink p={r.patient} /> },
                  { key: "dept", head: t("col.department"), width: "7.5rem", cell: (r) => name(r.clinic) },
                  { key: "in", head: t("col.checkIn"), width: "5.625rem", cell: (r) => <span className="tabular-nums">{sa(r.in)?.hm ?? "—"}</span> },
                  { key: "out", head: t("col.exit"), width: "5.625rem", cell: (r) => <span className="tabular-nums">{sa(r.out)?.hm ?? "—"}</span> },
                  { key: "dur", head: t("col.duration"), width: "9.375rem", cell: (r) => <Duration minutes={r.minutes} /> },
                  { key: "staff", head: t("col.onDuty"), width: "minmax(0,0.6fr)", cell: (r) => <span className="text-xs text-muted-foreground">{r.doctor ? name(r.doctor) : "—"}</span> },
                ]}
                item={(r) => (
                  <div className="flex items-start gap-3">
                    <Avatar size="sm">
                      <AvatarFallback>{initials(r.patient.name_en)}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">{name(r.patient)}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {name(r.clinic)} ·{" "}
                        <bdi dir="ltr">
                          {sa(r.in)?.hm} → {sa(r.out)?.hm}
                        </bdi>
                      </span>
                      <span className="text-xs text-muted-foreground">{r.doctor ? name(r.doctor) : "—"}</span>
                    </div>
                    <Duration minutes={r.minutes} stacked />
                  </div>
                )}
              />
              <RowsPager meta={d.meta} onPage={page} />
            </ReportCard>
          </>
        )
      }}
    </Frame>
  )
}

/* ================================================================== 4 · visits */

const VISIT_TONE: Record<Data<"visits">["rows"][number]["status"], StatusTone> = { completed: "success", inProgress: "info", confirmed: "success", pending: "warning", cancelled: "destructive", noShow: "neutral" }
const SOURCE_COLOR: Record<"online" | "walkin" | "phone" | "referral", string> = { online: "var(--chart-1)", walkin: "var(--chart-2)", phone: "var(--chart-3)", referral: "var(--chart-4)" }

function VisitsLive() {
  const t = useTranslations("patients.reports")
  const format = useFormatter()
  const dates = useDates()
  const { b, n } = useText()
  const when = useWhen()
  const name = useName()
  const pct = usePercentDelta()
  const { sel, set, page } = useSel()
  const load = useReportData("visits", toFilters("visits", sel))
  const sar = (v: number) => b({ en: `SAR ${n(Math.round(v))}`, ar: `${n(Math.round(v))} ر.س` })
  const kinds = ["completed", "confirmed", "cancelled", "noShow"] as const
  const bookings = ["online", "walkin", "phone", "referral"] as const
  return (
    <Frame
      report="visits"
      load={load}
      sel={sel}
      set={set}
      chips={(d) => <LiveChips value={sel.chip} onChange={(k) => set({ chip: k })} items={[{ key: "all", label: t("visits.chips.all"), count: d.chips.all }, ...kinds.map((k) => ({ key: k, label: t(`visits.chips.${k}`), count: d.chips[k] }))]} />}
      kpis={(d) => [
        { icon: "calendar-tick", label: t("visits.kpi.visits"), value: n(d.kpis.visits.value), delta: pct(d.kpis.visits.change_percent), caption: d.kpis.visits.change_percent === null ? undefined : t("visits.kpi.visitsCap") },
        { icon: "tick-circle", tile: "success", label: t("visits.kpi.completed"), value: `${format.number(d.kpis.completed.percent, { maximumFractionDigits: 0 })}%`, delta: n(d.kpis.completed.count), caption: t("visits.kpi.completedCap") },
        { icon: "close-circle", tile: "destructive", label: t("visits.kpi.cancelled"), value: `${format.number(d.kpis.cancelled.percent, { maximumFractionDigits: 0 })}%`, delta: n(d.kpis.cancelled.count), tone: "destructive", caption: t("visits.kpi.cancelledCap") },
        { icon: "wallet-money", label: t("visits.kpi.revenue"), value: sar(d.kpis.revenue.value), delta: pct(d.kpis.revenue.change_percent), caption: d.kpis.revenue.change_percent === null ? undefined : t("visits.kpi.revenueCap") },
      ]}
    >
      {(d) => {
        const byClinic = d.chart.by_clinic
        const maxClinic = Math.max(...byClinic.map((x) => x.value), 1)
        const online = d.chart.by_source.online
        const sourceTotal = bookings.reduce((s, k) => s + d.chart.by_source[k], 0)
        return (
          <>
            <div className="grid gap-4 md:gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <ReportCard title={t("visits.byClinic")} description={t("visits.byClinicDesc", { period: t(`period.${d.period}`, { range: dates.dayRange(d.range.from, d.range.to) }), count: n(d.meta.total) })}>
                {byClinic.length === 0 ? (
                  <EmptyState icon="search-normal-1" title={t("noRows")} description={t("noRowsText")} />
                ) : (
                  <>
                    <div className="hidden @min-[40rem]/rpt:block">
                      <VBars height={250} values={byClinic.map((x) => x.value)} labels={byClinic.map((x) => name(x))} vmax={Math.max(10, Math.ceil(maxClinic / 10) * 10)} highlight={0} ariaLabel={byClinic.map((x) => `${name(x)}: ${x.value}`).join(", ")} />
                    </div>
                    <div className="@min-[40rem]/rpt:hidden">
                      <HBars vmax={maxClinic} rows={byClinic.map((x, i) => ({ key: String(x.id), label: name(x), value: n(x.value), amount: x.value, color: i === 0 ? "bg-chart-1" : "bg-blue-200" }))} />
                    </div>
                  </>
                )}
              </ReportCard>
              <ReportCard title={t("visits.source")} description={t("visits.sourceDesc")}>
                <Donut
                  rows={bookings.map((k) => ({ key: k, label: t(`source.${k}`), value: d.chart.by_source[k], color: SOURCE_COLOR[k] }))}
                  center={`${sourceTotal === 0 ? 0 : Math.round((online / sourceTotal) * 100)}%`}
                  caption={t("visits.online")}
                />
              </ReportCard>
            </div>
            <ReportCard title={t("visits.table")} description={t("visits.tableDesc", { count: n(d.meta.total) })}>
              <ReportTable
                rows={d.rows}
                pageSize={50}
                rowKey={(r) => String(r.id)}
                columns={[
                  { key: "when", head: t("col.when"), width: "7.5rem", cell: (r) => <span className="tabular-nums">{when(r.at)}</span> },
                  { key: "patient", head: t("col.patient"), cell: (r) => <PatientLink p={r.patient} /> },
                  { key: "doctor", head: t("col.doctor"), width: "minmax(0,0.9fr)", cell: (r) => <span className="truncate">{name(r.doctor)}</span> },
                  { key: "clinic", head: t("col.clinic"), width: "6.5rem", cell: (r) => name(r.clinic) },
                  { key: "booking", head: t("col.booking"), width: "5.5rem", cell: (r) => <span className="text-muted-foreground">{r.booking ? t(`source.${r.booking}`) : "—"}</span> },
                  { key: "status", head: t("col.status"), width: "7.5rem", cell: (r) => <StatusBadge tone={VISIT_TONE[r.status]}>{t(`status.${r.status}`)}</StatusBadge> },
                  { key: "amount", head: t("col.amount"), width: "6rem", cell: (r) => <span className="font-medium tabular-nums">{r.amount === null ? "—" : sar(r.amount)}</span> },
                ]}
                item={(r) => (
                  <div className="flex items-start gap-3">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-sm font-medium">{name(r.patient)}</span>
                      <span className="text-xs text-muted-foreground">
                        {name(r.doctor)} · {name(r.clinic)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {when(r.at)} · {r.booking ? t(`source.${r.booking}`) : "—"}
                      </span>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-sm font-medium tabular-nums">{r.amount === null ? "—" : sar(r.amount)}</span>
                      <StatusBadge tone={VISIT_TONE[r.status]}>{t(`status.${r.status}`)}</StatusBadge>
                    </div>
                  </div>
                )}
              />
              <RowsPager meta={d.meta} onPage={page} />
            </ReportCard>
          </>
        )
      }}
    </Frame>
  )
}

/* ================================================================== 5 · duplicates */

const DUP_FIELDS = ["name", "phone", "whatsapp", "nationalId", "birth", "visits", "lastVisit"] as const
type DupField = (typeof DUP_FIELDS)[number]

function DuplicatesLive() {
  const t = useTranslations("patients.reports")
  const td = useTranslations("patients.reports.duplicates")
  const tl = useTranslations("patients.reports.live")
  const { n } = useText()
  const { sel, set } = useSel()
  const [extra, setExtra] = React.useState<ApiDuplicateGroup[]>([])
  const [pageNo, setPageNo] = React.useState(1)
  const [more, setMore] = React.useState(false)
  const [gone, setGone] = React.useState<Set<number>>(() => new Set())
  const filters = toFilters("duplicates", { ...sel, page: 1 })
  const load = useReportData("duplicates", filters)
  const key = JSON.stringify(filters)

  // A new filter starts over from the first pairs.
  /* eslint-disable react-hooks/set-state-in-effect -- the loaded pairs belong to one filter */
  React.useEffect(() => {
    setExtra([])
    setPageNo(1)
    setGone(new Set())
  }, [key])
  /* eslint-enable react-hooks/set-state-in-effect */

  const loadMore = async () => {
    setMore(true)
    try {
      const res = await getPatientReport("duplicates", { ...filters, page: pageNo + 1 })
      setExtra((e) => [...e, ...res.data.rows])
      setPageNo((p) => p + 1)
    } catch {
      toast.error(tl("loadFailedMore"), { description: t("loadFailedText"), retry: () => void loadMore() })
    } finally {
      setMore(false)
    }
  }

  const dismiss = async (g: ApiDuplicateGroup) => {
    try {
      await dismissPatientDuplicate(g.id)
      setGone((s) => new Set(s).add(g.id))
      toast.info(td("dismissed"), {
        description: td("dismissedText"),
        action: {
          label: td("undo"),
          onClick: () => {
            undoPatientDuplicate(g.id)
              .then(() => setGone((s) => { const next = new Set(s); next.delete(g.id); return next }))
              .catch(() => toast.error(tl("dismissFailed"), { description: tl("dismissFailedText"), retry: () => void undoPatientDuplicate(g.id).then(() => setGone((s) => { const next = new Set(s); next.delete(g.id); return next })) }))
          },
        },
      })
    } catch {
      toast.error(tl("dismissFailed"), { description: tl("dismissFailedText"), retry: () => void dismiss(g) })
    }
  }

  const reasons = ["phone", "whatsapp", "nationalId", "nameBirth"] as const
  return (
    <Frame
      report="duplicates"
      load={load}
      sel={sel}
      set={set}
      chips={(d) => <LiveChips value={sel.chip} onChange={(k) => set({ chip: k })} items={[{ key: "all", label: td("chips.all"), count: d.chips.all }, ...reasons.map((r) => ({ key: r, label: td(`chips.${r}`), count: d.chips[r] }))]} />}
      kpis={(d) => [
        { icon: "people", tile: "info", label: td("kpi.groups"), value: n(d.kpis.groups.value), delta: `+${n(d.kpis.groups.new_this_week)}`, tone: "warning", caption: td("kpi.groupsCap") },
        { icon: "profile-2user", label: td("kpi.affected"), value: n(d.kpis.affected.value), delta: `${Math.round(d.kpis.affected.percent)}%`, tone: "info", caption: td("kpi.affectedCap") },
        { icon: "danger", tile: "destructive", label: td("kpi.high"), value: n(d.kpis.high.value), delta: n(d.kpis.high.value), tone: "destructive", caption: td("kpi.highCap") },
        { icon: "tick-circle", tile: "success", label: td("kpi.merged"), value: n(d.kpis.merged.value), delta: signed(d.kpis.merged.change, n(Math.abs(d.kpis.merged.change))), caption: td("kpi.mergedCap") },
      ]}
    >
      {(d) => {
        const all = [...d.rows, ...extra].filter((g) => !gone.has(g.id))
        const total = Math.max(0, d.meta.total - gone.size)
        return all.length === 0 ? (
          <div className="rounded-xl border bg-card">
            <EmptyState icon="people" title={td("none")} description={td("noneText")} className="py-14" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {all.map((g) => (
              <DupGroupCard key={g.id} group={g} onDismiss={() => void dismiss(g)} />
            ))}
            {all.length < total && (
              <Button variant="outline" className="h-10" disabled={more} onClick={() => void loadMore()}>
                {more ? tl("loadingMore") : t("loadMore")}
              </Button>
            )}
          </div>
        )
      }}
    </Frame>
  )
}

function DupGroupCard({ group: g, onDismiss }: { group: ApiDuplicateGroup; onDismiss: () => void }) {
  const t = useTranslations("patients.reports.duplicates")
  const { b, n } = useText()
  const dates = useDates()
  const nameMatch = g.matched.includes("name") && !g.reasons.includes("nameBirth")
  const actions = (
    <>
      <Button variant="outline" size="sm" onClick={onDismiss}>
        {t("notDup")}
      </Button>
      <Button size="sm" asChild>
        <Link href={`/patients/merge?a=${g.keep.id}&b=${g.drop.id}`}>{t("mergeInto", { mrn: g.keep.mrn })}</Link>
      </Button>
    </>
  )
  const values = (p: ApiDuplicateFile): Record<DupField, React.ReactNode> => ({
    name: b({ en: p.name_en, ar: p.name_ar }),
    phone: p.phone ? <bdi dir="ltr">{p.phone}</bdi> : null,
    whatsapp: p.whatsapp ? <bdi dir="ltr">{p.whatsapp}</bdi> : null,
    nationalId: p.national_id ? <bdi dir="ltr">{p.national_id}</bdi> : null,
    birth: p.birth_date ? dates.short(p.birth_date) : null,
    visits: n(p.visits),
    lastVisit: p.last_visit_at ? dates.short(p.last_visit_at) : null,
  })
  return (
    <section className="@container/dup flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <header className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={g.high ? "destructive" : "warning"}>{g.high ? t("high") : t("medium")}</StatusBadge>
        {g.reasons.map((r) => (
          <Badge key={r} variant="outline">
            {t(`reason.${r}`)}
          </Badge>
        ))}
        {nameMatch && <Badge variant="outline">{t("sameName")}</Badge>}
        <span className="flex-1" />
        <div className="hidden items-center gap-2 @min-[40rem]/dup:flex">{actions}</div>
      </header>
      <div className="grid gap-3 @min-[40rem]/dup:grid-cols-2 @min-[40rem]/dup:gap-4">
        {(["keep", "drop"] as const).map((side) => {
          const p = g[side]
          const vals = values(p)
          return (
            <div key={side} className={cn("flex flex-col gap-2.5 rounded-xl border p-4", side === "keep" && "bg-background")}>
              <div className="flex items-center gap-2.5">
                <Avatar>
                  <AvatarFallback>{initials(p.name_en)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <Link href={patientHref(String(p.id))} className="truncate text-sm font-medium hover:underline">
                    {b({ en: p.name_en, ar: p.name_ar })}
                  </Link>
                  <bdi dir="ltr" className="text-xs text-muted-foreground tabular-nums rtl:text-right">
                    MRN {bareMrn(p.mrn)}
                  </bdi>
                </div>
                <Badge variant={side === "keep" ? "default" : "secondary"}>{side === "keep" ? t("keep") : t("merge")}</Badge>
              </div>
              <dl className="flex flex-col gap-0.5">
                {DUP_FIELDS.map((f) => {
                  const hit = g.matched.includes(f as never)
                  return (
                    <div key={f} className={cn("flex items-center gap-2 rounded-md px-2 py-2 text-xs", hit && "bg-accent", (f === "name" || f === "whatsapp") && "hidden @min-[40rem]/dup:flex")}>
                      <dt className="w-27 shrink-0 text-muted-foreground">{t(`field.${f}`)}</dt>
                      <dd className={cn("min-w-0 flex-1 font-medium tabular-nums", hit ? "text-accent-foreground" : !vals[f] && "text-muted-foreground")}>{vals[f] ?? "—"}</dd>
                    </div>
                  )
                })}
              </dl>
            </div>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-2 @min-[40rem]/dup:hidden *:h-10">{actions}</div>
    </section>
  )
}

/* ================================================================== 6 · incomplete */

function IncompleteLive() {
  const t = useTranslations("patients.reports")
  const na = useNotAvailable()
  const format = useFormatter()
  const dates = useDates()
  const { n } = useText()
  const { sel, set, page } = useSel()
  const load = useReportData("incomplete", toFilters("incomplete", sel))
  const chipFields = ["nationalId", "address", "nationality", "birthDate"] as const
  return (
    <Frame
      report="incomplete"
      load={load}
      sel={sel}
      set={set}
      chips={(d) => <LiveChips value={sel.chip} onChange={(k) => set({ chip: k })} items={[{ key: "all", label: t("incomplete.chips.all"), count: d.chips.all }, ...chipFields.map((f) => ({ key: f, label: t(`incomplete.chips.${f}`), count: d.chips[f] }))]} />}
      kpis={(d) => [
        { icon: "warning-2", tile: "warning", label: t("incomplete.kpi.files"), value: n(d.kpis.files.value) },
        { icon: "chart-2", label: t("incomplete.kpi.share"), value: `${format.number(d.kpis.share.percent, { maximumFractionDigits: 0 })}%`, delta: n(d.kpis.share.of), tone: "info", caption: t("incomplete.kpi.shareCap") },
        { icon: "personalcard", tile: "info", label: t("incomplete.kpi.most"), value: d.kpis.most ? t(`incomplete.field.${d.kpis.most.field}`) : "—", delta: d.kpis.most ? n(d.kpis.most.value) : undefined, tone: "warning", caption: t("incomplete.kpi.mostCap") },
        { icon: "tick-circle", tile: "success", label: t("incomplete.kpi.completed"), value: na },
      ]}
    >
      {(d) => {
        const fields = (Object.keys(d.chart.fields) as ApiMissingField[]).map((f) => ({ f, v: d.chart.fields[f] }))
        const half = Math.ceil(fields.length / 2)
        const vmax = Math.max(1, ...fields.map((x) => x.v))
        return (
          <>
            <ReportCard title={t("incomplete.chart")} description={t("incomplete.chartDesc")}>
              <div className="grid gap-3.5 @min-[40rem]/rpt:grid-cols-2 @min-[40rem]/rpt:gap-10">
                {[fields.slice(0, half), fields.slice(half)].map((col, i) => (
                  <HBars key={i} vmax={vmax} rows={col.map(({ f, v }) => ({ key: f, label: t(`incomplete.field.${f}`), value: n(v), amount: v, color: v > vmax * 0.6 ? "bg-warning" : "bg-chart-1" }))} />
                ))}
              </div>
            </ReportCard>
            <ReportCard title={t("incomplete.table")} description={t("incomplete.tableDesc", { count: n(d.meta.total) })}>
              <ReportTable
                rows={d.rows}
                pageSize={50}
                rowKey={(r) => String(r.id)}
                columns={
                  [
                    { key: "patient", head: t("col.patient"), cell: (r) => <PatientLink p={r.patient} /> },
                    { key: "missing", head: t("col.missing"), width: "minmax(0,1.2fr)", cell: (r) => <MissingBadges fields={r.missing} /> },
                    { key: "pct", head: t("col.completeness"), width: "9rem", cell: (r) => <Completeness done={r.completeness.complete} of={r.completeness.total} /> },
                    { key: "last", head: t("col.lastVisit"), width: "6.5rem", cell: (r) => <span className="tabular-nums">{r.last_visit_at ? dates.short(r.last_visit_at) : "—"}</span> },
                    { key: "by", head: t("col.registeredBy"), width: "minmax(0,0.7fr)", cell: (r) => <span className="truncate text-muted-foreground">{r.staff?.name ?? "—"}</span> },
                    { key: "act", head: <span className="sr-only">{t("incomplete.complete")}</span>, width: "6.5rem", cell: (r) => <CompleteButton id={r.id} /> },
                  ] satisfies Column<Data<"incomplete">["rows"][number]>[]
                }
                item={(r) => (
                  <div className="flex flex-col items-start gap-2">
                    <PatientTitle p={r.patient} />
                    <MissingBadges fields={r.missing} />
                    <Completeness done={r.completeness.complete} of={r.completeness.total} />
                    <span className="text-xs text-muted-foreground tabular-nums">{t("incomplete.lastVisitBy", { date: r.last_visit_at ? dates.short(r.last_visit_at) : "—", name: r.staff?.name ?? "—" })}</span>
                    <CompleteButton id={r.id} />
                  </div>
                )}
              />
              <RowsPager meta={d.meta} onPage={page} />
            </ReportCard>
          </>
        )
      }}
    </Frame>
  )
}

function MissingBadges({ fields }: { fields: ApiMissingField[] }) {
  const t = useTranslations("patients.reports.incomplete.field")
  return (
    <div className="flex flex-wrap gap-1">
      {fields.map((f) => (
        <StatusBadge key={f} tone="warning">
          {t(f)}
        </StatusBadge>
      ))}
    </div>
  )
}

function Completeness({ done, of }: { done: number; of: number }) {
  const value = of === 0 ? 0 : done / of
  const pct = Math.round(value * 100)
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-22 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn("h-full rounded-full", value >= 0.85 ? "bg-success" : "bg-warning")} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium tabular-nums">{pct}%</span>
    </div>
  )
}

function CompleteButton({ id }: { id: number }) {
  const t = useTranslations("patients.reports.incomplete")
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={patientHref(String(id), "edit")}>
        <Icon name="edit-2" size={16} />
        {t("complete")}
      </Link>
    </Button>
  )
}
