import { api } from "./client.ts"
import type { ApiLabTube } from "./lab-tests.ts"

/** Lab > Worklist (LAB-03): shapes and calls of /api/lab/worklist/summary, /api/lab/orders and the collect, export and label calls (docs/api/lab-worklist.md in the API repo). */
export type ApiWorklistStatus = "collect" | "lab" | "validate" | "ready" | "rejected"
export type ApiWorklistFilter = "all" | "collect" | "lab" | "validate" | "ready"

export type ApiWorklistSummary = {
  date: string
  orders: { count: number; last_week: number; change_pct: number | null }
  counts: Record<ApiWorklistFilter, number>
  collect: { stat: number; longest_wait_min: number | null }
  in_lab: { avg_min: number | null }
  critical: { count: number; call_by: string | null }
}

/** The instant the status line counts from; `reason` is the rejection reason of a Recollect row. */
export type ApiWorklistLine = { kind: ApiWorklistStatus; at: string | null; reason: string | null }

export type ApiWorklistTest = { code: string | null; name_en: string | null; name_ar: string | null }

export type ApiWorklistTube = { no: number; type: ApiLabTube; volume_ml: number | null; tests: { code: string; name_en: string; name_ar: string }[] }

export type ApiWorklistOrder = {
  id: number
  no: string
  status: ApiWorklistStatus
  priority: "routine" | "stat"
  place: "room" | "clinic" | "home"
  fasting: boolean
  ticket: string | null
  created_at: string
  patient: { id: number; mrn: string; name_en: string; name_ar: string; initials: string; sex: "male" | "female"; age_months: number | null }
  doctor: { name_en: string; name_ar: string } | null
  /** The first three tests. */
  tests: ApiWorklistTest[]
  tests_count: number
  line: ApiWorklistLine
  critical: boolean
  /** The tubes still to collect (empty once the order is past collection). */
  tubes: ApiWorklistTube[]
}

export type ApiWorklistPage = { data: ApiWorklistOrder[]; meta: { total: number; page: number; per_page: number; last_page: number } }

export type WorklistQuery = { date?: string; status: ApiWorklistFilter; search: string; page: number; perPage: number; refresh?: boolean }

export type CollectInput = { id_checked: true; tube_nos: number[]; time: string; fasting_confirmed: boolean | null }

export type ApiCollected = { data: ApiWorklistOrder; collected: number; tubes_left: number; labels: number; printer: string }

export const getWorklistSummary = (date: string | undefined, signal?: AbortSignal) =>
  api.get<{ data: ApiWorklistSummary }>("/api/lab/worklist/summary", { query: { date }, signal })

export const listWorklist = (q: WorklistQuery, signal?: AbortSignal) =>
  api.get<ApiWorklistPage>("/api/lab/orders", {
    query: { date: q.date, status: q.status === "all" ? undefined : q.status, search: q.search.trim() || undefined, page: q.page, per_page: q.perPage, refresh: q.refresh ? 1 : undefined },
    signal,
  })

export const collectSample = (no: string, body: CollectInput) => api.post<ApiCollected>(`/api/lab/orders/${encodeURIComponent(no)}/collect`, body)

export const exportWorklist = (locale: "en" | "ar", date?: string) => api.blob("/api/lab/orders/export", { query: { locale, date } })

export const printWorklistLabels = (date?: string) => api.post<{ data: { labels: number; printer: string } }>("/api/lab/labels/print", date ? { date } : {})
