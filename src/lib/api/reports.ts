import { api } from "./client.ts"

/** Reports > Overview (REP-01): shapes and calls of /api/reports (docs/api/reports-overview.md in the API repo). */
export type ApiReportFigureKind = "relative" | "points" | "abs"
export type ApiReportMeasure = "visits" | "noShowRate" | "revenue" | "claimRejections" | "labTurnaround" | "returns30" | "visitsPerDoctor" | "notesOnTime"
export type ApiReportAreaId = "operations" | "finance" | "clinical" | "doctors"

/** `now` and `before` are null where the figure has no source yet (claim rejections, lab turnaround) or no data in the period. */
export type ApiReportFigure = {
  now: number | null
  before: number | null
  kind: ApiReportFigureKind
  unit: "count" | "percent" | "sar" | "hours"
}

/** The last ten open days, oldest first; a day with no data is null. */
export type ApiReportSeries = {
  measure: ApiReportMeasure
  unit: string
  days: { day: string; value: number | null }[]
}

export type ApiReportArea = {
  id: ApiReportAreaId
  figures: ApiReportMeasure[]
  series: ApiReportSeries | null
}

export type ApiReportSchedule = { frequency: "daily" | "weekly" | "monthly" | "quarterly"; day: number | null }
export type ApiReportFavourite = { id: number; name: { en: string; ar: string }; area: ApiReportAreaId; last_run_at: string | null; schedule: ApiReportSchedule | null }

export type ApiReportsOverview = {
  period: {
    from: string
    to: string
    compare_from: string
    compare_to: string
  }
  /** Only the figures the user's areas include. */
  figures: Partial<Record<ApiReportMeasure, ApiReportFigure>>
  collected_pct: number | null
  missed_visits: number | null
  areas: ApiReportArea[]
  /** The user's own latest stars (REP-06). Returns and schedules wait for their pages: null. */
  favourites: ApiReportFavourite[]
  returns_due: null
  next_send: null
  /** When the figures were last computed (UTC); they are refreshed in the queue, so they can be a few minutes old. */
  as_of: string | null
  can: {
    operations: boolean
    finance: boolean
    export: boolean
    create: boolean
    returns: boolean
  }
}

/** The counts behind the Library, Schedules and Official returns badges; null while that page is not on the API. */
export type ApiReportTabCounts = {
  library: number | null
  schedules: number | null
  returns: number | null
}

export const getReportsOverview = (signal?: AbortSignal) => api.get<{ data: ApiReportsOverview }>("/api/reports/overview", { signal })
export const getReportsTabCounts = (signal?: AbortSignal) => api.get<{ data: ApiReportTabCounts }>("/api/reports/tab-counts", { signal })

/* ------------------------------------------------------------------ Operations dashboard (REP-02) */

/** The Filters bar's values as the API takes them (docs/api/reports-operations.md). `branch` is "session", "all" or a branch id. */
export type ApiReportsFilters = {
  from: string
  to: string
  period: "today" | "week" | "month" | "custom"
  compare: boolean
  branch: string
  clinic: string
  doctor: string
  payer: string
}

/** `before` is null when the comparison is off or starts before the months the dashboard covers. */
export type ApiOpsFigure = { now: number | null; before: number | null }

export type ApiOpsClinic = {
  id: number
  branch_id: number
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  visits: number
  /** Null when the clinic had no appointments due, or under a payer filter (an appointment has no payer). */
  no_show_pct: number | null
  avg_wait_min: number | null
  rooms_pct: number | null
}

export type ApiReportsOperations = {
  period: {
    from: string
    to: string
    compare: boolean
    compare_from: string | null
    compare_to: string | null
    whole_month: boolean
  }
  /** The filters the server ran with (a branch the user may not read is replaced by their own). */
  filters: ApiReportsFilters
  kpis: {
    visits: ApiOpsFigure
    new_patients: ApiOpsFigure & { share_pct: number | null }
    avg_wait: ApiOpsFigure
    no_show: ApiOpsFigure & {
      worst_clinic_id: number | null
      worst_pct: number | null
    }
  }
  /** The last ten open days, oldest first. */
  visits_per_day: { day: string; value: number }[]
  clinics: ApiOpsClinic[]
  /** When the figures were last computed (UTC); they are refreshed in the queue, so they can be a few minutes old. */
  as_of: string | null
  can: { export: boolean; schedule: boolean }
}

export type ApiReportsLookups = {
  session_branch: number
  branches: { id: number; name_en: string; name_ar: string }[]
  clinics: {
    id: number
    branch_id: number
    name_en: string
    name_ar: string
  }[]
  doctors: {
    id: number
    branch_id: number
    clinic_id: number | null
    name_en: string
    name_ar: string
  }[]
  payers: { id: string; name_en: string; name_ar: string }[]
}

/* ------------------------------------------------------------------ Finance dashboard (REP-03) */

/** Revenue (before VAT, credit notes taken off) in SAR; `before` is null when the comparison is off or starts before the covered months. */
export type ApiFinRevenue = { now: number; before: number | null }

export type ApiFinPayer = {
  /** "self" (patients: cash and cards) or the insurer key. */
  id: string
  /** Null for "self": the page names that row. */
  name_en: string | null
  name_ar: string | null
  revenue: number
  share_pct: number
}

export type ApiReportsFinance = {
  period: ApiReportsOperations["period"]
  /** The filters the server ran with (a branch the user may not read is replaced by their own). */
  filters: ApiReportsFilters
  kpis: {
    revenue: ApiFinRevenue
    /** Payments taken less refunds paid in the period; `billed_pct` is over the invoice totals with VAT (null when nothing was billed). */
    collected: { now: number; billed_pct: number | null }
    /** Claims are not on the API yet (claims module): always null, the page says "Not available yet". */
    claims_waiting: null
    rejected: null
  }
  /** The five whole months before this one and this month so far, oldest first ("YYYY-MM", SAR). */
  revenue_by_month: { month: string; value: number }[]
  /** Each payer's share of the period's revenue, largest first; empty when there is no revenue. */
  who_paid: ApiFinPayer[]
  /** Claim rejection reasons: not on the API yet (claims module), always null. */
  rejections: null
  as_of: string | null
  can: { export: boolean; schedule: boolean }
}

/* ------------------------------------------------------------------ Doctors dashboard (REP-05) */

/** One doctor of the covered branches (docs/api/reports-doctors.md). A figure with nothing behind it in the period is null. */
export type ApiDoctorsRow = {
  id: number
  branch_id: number
  name_en: string
  name_ar: string
  clinic: { id: number; name_en: string; name_ar: string; short_en: string; short_ar: string } | null
  visits: number
  avg_visit_min: number | null
  notes_on_time_pct: number | null
  /** The patient survey is not built yet: always null. */
  rating: null
}

export type ApiReportsDoctors = {
  period: ApiReportsOperations["period"]
  filters: ApiReportsFilters
  kpis: {
    working: { now: number; on_leave: number; clinics: number }
    /** Visits a doctor a day; `before` is null when the comparison is off or not covered. */
    per_day: { now: number | null; before: number | null }
    notes_on_time: { now: number | null }
    rating: { now: null; answers: null }
  }
  /** Most visits first. */
  doctors: ApiDoctorsRow[]
  as_of: string | null
  can: { export: boolean; schedule: boolean }
}

export type ApiReportExportFormat = "pdf" | "xlsx" | "csv"
/** The dashboards the API exports: Operations (REP-02), Finance (REP-03), Clinical (REP-04) and Doctors (REP-05). */
export type ApiReportExportDashboard = "operations" | "finance" | "clinical" | "doctors"
export type ApiReportDashboard = ApiReportExportDashboard
export type ApiReportExportInput = ApiReportsFilters & {
  /** "report" exports a saved report (REP-07) and needs its id. */
  dashboard: ApiReportExportDashboard | "report"
  report?: number
  format: ApiReportExportFormat
  charts: boolean
  tables: boolean
  cover: boolean
  lang: "en" | "ar"
}
export type ApiReportExport = {
  id: number
  dashboard: ApiReportExportDashboard | "report"
  format: ApiReportExportFormat
  status: "queued" | "ready" | "failed"
  file_name: string | null
}

export const filterQuery = (f: ApiReportsFilters) => ({
  from: f.from,
  to: f.to,
  period: f.period,
  compare: f.compare ? 1 : 0,
  branch: f.branch,
  clinic: f.clinic,
  doctor: f.doctor,
  payer: f.payer,
})

export const getReportsOperations = (f: ApiReportsFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiReportsOperations }>("/api/reports/dashboards/operations", { query: filterQuery(f), signal })
export const getReportsFinance = (f: ApiReportsFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiReportsFinance }>("/api/reports/dashboards/finance", { query: filterQuery(f), signal })
export const getReportsDoctors = (f: ApiReportsFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiReportsDoctors }>("/api/reports/dashboards/doctors", { query: filterQuery(f), signal })
export const getReportsLookups = (signal?: AbortSignal) => api.get<{ data: ApiReportsLookups }>("/api/reports/lookups", { signal })
export const createReportExport = (input: ApiReportExportInput) =>
  api.post<{ data: ApiReportExport }>("/api/reports/exports", {
    ...input,
    compare: input.compare ? 1 : 0,
  })
export const getReportExport = (id: number, signal?: AbortSignal) => api.get<{ data: ApiReportExport }>(`/api/reports/exports/${id}`, { signal })
export const downloadReportExport = (id: number) => api.blob(`/api/reports/exports/${id}/download`)

/** Reports > Library (REP-06): shapes and calls of /api/reports/library (docs/api/reports-library.md in the API repo). */
export type ApiLibraryFilter = "all" | "favourites" | "mine" | "shared" | "scheduled"
export type ApiLibraryCounts = Record<ApiLibraryFilter, number>

export type ApiLibraryReport = {
  id: number
  name: { en: string; ar: string }
  description: { en: string; ar: string }
  area: ApiReportAreaId
  owner: { id: number; name: string; initials: string } | null
  last_run_at: string | null
  schedule: ApiReportSchedule | null
  favourite: boolean
}

export type ApiLibraryPage = { data: ApiLibraryReport[]; meta: { total: number; counts: ApiLibraryCounts }; can: { create: boolean } }

/** The first page asks for `per_page` rows; "Show more" asks for the next ones with `offset`. */
export type ApiLibraryQuery = { filter: ApiLibraryFilter; q: string; offset: number; per_page: number }

export const getReportLibrary = (query: ApiLibraryQuery, signal?: AbortSignal) => {
  const params = new URLSearchParams({ filter: query.filter, offset: String(query.offset), per_page: String(query.per_page) })
  if (query.q.trim()) params.set("q", query.q.trim())
  return api.get<ApiLibraryPage>(`/api/reports/library?${params.toString()}`, { signal })
}

export type ApiLibraryStar = { data: { id: number; favourite: boolean }; meta: { counts: ApiLibraryCounts } }
export const starReport = (id: number) => api.put<ApiLibraryStar>(`/api/reports/favourites/${id}`)
export const unstarReport = (id: number) => api.delete<ApiLibraryStar>(`/api/reports/favourites/${id}`)
