import { api } from "./client.ts"

/** Reports > Overview (REP-01): shapes and calls of /api/reports (docs/api/reports-overview.md in the API repo). */
export type ApiReportFigureKind = "relative" | "points" | "abs"
export type ApiReportMeasure = "visits" | "noShowRate" | "revenue" | "claimRejections" | "labTurnaround" | "returns30" | "visitsPerDoctor" | "notesOnTime"
export type ApiReportAreaId = "operations" | "finance" | "clinical" | "doctors"

/** `now` and `before` are null where the figure has no source yet (claim rejections, lab turnaround) or no data in the period. */
export type ApiReportFigure = { now: number | null; before: number | null; kind: ApiReportFigureKind; unit: "count" | "percent" | "sar" | "hours" }

/** The last ten open days, oldest first; a day with no data is null. */
export type ApiReportSeries = { measure: ApiReportMeasure; unit: string; days: { day: string; value: number | null }[] }

export type ApiReportArea = { id: ApiReportAreaId; figures: ApiReportMeasure[]; series: ApiReportSeries | null }

export type ApiReportSchedule = { frequency: "daily" | "weekly" | "monthly" | "quarterly"; day: number | null }
export type ApiReportFavourite = { id: number; name: { en: string; ar: string }; area: ApiReportAreaId; last_run_at: string | null; schedule: ApiReportSchedule | null }

export type ApiReportsOverview = {
  period: { from: string; to: string; compare_from: string; compare_to: string }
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
  can: { operations: boolean; finance: boolean; export: boolean; create: boolean; returns: boolean }
}

/** The counts behind the Library, Schedules and Official returns badges; null while that page is not on the API. */
export type ApiReportTabCounts = { library: number | null; schedules: number | null; returns: number | null }

export const getReportsOverview = (signal?: AbortSignal) => api.get<{ data: ApiReportsOverview }>("/api/reports/overview", { signal })
export const getReportsTabCounts = (signal?: AbortSignal) => api.get<{ data: ApiReportTabCounts }>("/api/reports/tab-counts", { signal })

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
