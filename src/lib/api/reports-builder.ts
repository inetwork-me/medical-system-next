import { api } from "./client.ts"
import type { ApiReportAreaId, ApiReportsFilters } from "./reports.ts"
import type { ApiSavedRow, ApiSavedText } from "./reports-saved.ts"

/** Reports > Library > Report builder (REP-08): shapes and calls of docs/api/reports-builder.md in the API repo. */
export type ApiBuilderMeasure = {
  id: string
  /** False while no summary answers it: the option is switched off with "Not available yet". */
  available: boolean
  /** The groupings it can run with today. */
  groups: string[]
}

export type ApiBuilderSource = {
  id: string
  /** False when the user's role may not see this source's figures (Invoices needs the finance area): nothing of it is available then. */
  allowed: boolean
  available: boolean
  measures: ApiBuilderMeasure[]
  groups: string[]
  folder: ApiReportAreaId
  status: boolean
}

export type ApiBuilderCatalog = {
  sources: ApiBuilderSource[]
  folders: ApiReportAreaId[]
  can: { share: boolean }
}

/** What a saved report stores: never a row or a figure. */
export type ApiReportDefinition = {
  source: string
  measure: string
  group_by: string
  then_by: string | null
  chart: "bars" | "line" | "table"
  dated: boolean
  status: boolean
  filters: ApiReportsFilters
}

export type ApiBuilderPreview = {
  period: { from: string; to: string; compare: boolean; compare_from: string | null; compare_to: string | null; whole_month: boolean }
  /** One row per group: the bars and the line. */
  rows: ApiSavedRow[]
  /** The first ten rows of the table; with Then by, each group split by the second dimension. */
  table: (ApiSavedRow & { sub?: ApiSavedText })[]
  table_total: number
  as_of: string | null
}

export type ApiReportVisibility = "me" | "team" | "everyone"

export type ApiBuilderReport = {
  id: number
  name: ApiSavedText
  description: ApiSavedText
  folder: ApiReportAreaId
  visibility: ApiReportVisibility
  own: boolean
  owner: string | null
  definition: ApiReportDefinition
}

export type ApiReportSaveInput = ApiReportDefinition & { name: string; purpose: string | null; folder: ApiReportAreaId; visibility: ApiReportVisibility }
export type ApiReportSaved = { id: number; folder: ApiReportAreaId; action: "created" | "updated" | "copied" }

export const getBuilderCatalog = () => api.get<{ data: ApiBuilderCatalog }>("/api/reports/builder/catalog")
export const getBuilderReport = (id: number, signal?: AbortSignal) => api.get<{ data: ApiBuilderReport }>(`/api/reports/builder/reports/${id}`, { signal })
export const previewReport = (definition: ApiReportDefinition, signal?: AbortSignal) => api.post<{ data: ApiBuilderPreview }>("/api/reports/builder/preview", definition, { signal })
export const createReport = (input: ApiReportSaveInput) => api.post<{ data: ApiReportSaved }>("/api/reports/saved", input)
/** Replaces the user's own report in place; someone else's stays and the answer is the new copy's id. */
export const updateReport = (id: number, input: ApiReportSaveInput) => api.put<{ data: ApiReportSaved }>(`/api/reports/saved/${id}`, input)
