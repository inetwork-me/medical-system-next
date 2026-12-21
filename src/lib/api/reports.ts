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

export type ApiReportsOverview = {
  period: { from: string; to: string; compare_from: string; compare_to: string }
  /** Only the figures the user's areas include. */
  figures: Partial<Record<ApiReportMeasure, ApiReportFigure>>
  collected_pct: number | null
  missed_visits: number | null
  areas: ApiReportArea[]
  /** Favourites, returns and schedules wait for their pages: an empty list and null. */
  favourites: never[]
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
