import { api } from "./client.ts"
import type { ApiLabTube } from "./lab-tests.ts"
import type { ApiWorklistOrder } from "./lab-worklist.ts"

/** Lab > Samples (LAB-04): shapes and calls of /api/lab/samples/*, /api/lab/queue/call-next and the reject call (docs/api/lab-samples.md in the API repo). */
export type ApiQueueOrder = ApiWorklistOrder & {
  /** Every test of the order, not only the first three. */
  queued_at: string
  called: boolean
  recollect_reason: string | null
}

export type ApiQueue = { data: ApiQueueOrder[]; meta: { total: number; rooms: number[]; called: number } }

export type ApiTubeState = "pending" | "collected" | "received" | "analyzer" | "resulted" | "rejected"

export type ApiTrackedTube = {
  barcode: string
  order_no: string
  patient: { name_en: string | null; name_ar: string | null }
  tube: ApiLabTube
  state: ApiTubeState
  collected_at: string | null
  received_at: string | null
}

export type ApiPageMeta = { total: number; page: number; per_page: number; last_page: number }

export type ApiTracker = { data: ApiTrackedTube[]; counts: { collected: number; received: number; transit: number }; meta: ApiPageMeta }

export type ApiRejectReason = "hemolyzed" | "clotted" | "qns" | "wrong_tube" | "label"

export type ApiRejection = {
  id: number
  patient: { name_en: string | null; name_ar: string | null }
  reason: ApiRejectReason
  tube: ApiLabTube
  at: string
  outcome: "recollecting" | "done" | "none"
  done_at: string | null
}

export type ApiRejections = { data: ApiRejection[]; share_pct: number | null; meta: ApiPageMeta & { collected: number } }

export type ApiCalled = { no: string; ticket: string | null; room: number; patient: { name_en: string; name_ar: string } }

export type ApiScanResult = "received" | "check" | "already" | "rejected" | "unknown"

export type ApiScanProblem = { reason: "info" } | { reason: "stability"; analyte: string; hours: number; age_min: number }

export type ApiScan = {
  result: ApiScanResult
  code: string
  order?: { no: string; priority: "routine" | "stat"; place: "room" | "clinic" | "home" }
  patient?: { name_en: string | null; name_ar: string | null }
  doctor?: { name_en: string; name_ar: string } | null
  tube?: { no: number; type: ApiLabTube; collected_at: string | null }
  test?: { code: string; name_en: string; name_ar: string } | null
  at?: string
  noted?: boolean
  recollect?: boolean
  problem?: ApiScanProblem
}

export type ApiRejectedTube = {
  order_no: string
  status: string
  tube_no: number
  new_tube_no: number | null
  ticket: string | null
  told_doctor: boolean
  doctor_notified: boolean
  doctor: { name_en: string; name_ar: string } | null
}

export type SamplesQuery = { date?: string; page?: number; perPage?: number; refresh?: boolean }

export type RejectTubeInput = { reason: ApiRejectReason; recollect: boolean; tell_doctor: boolean }

const q = (s: SamplesQuery) => ({ date: s.date, page: s.page, per_page: s.perPage, refresh: s.refresh ? 1 : undefined })

export const getSamplesQueue = (signal?: AbortSignal) => api.get<ApiQueue>("/api/lab/samples/queue", { signal })

export const getSamplesTracker = (s: SamplesQuery, signal?: AbortSignal) => api.get<ApiTracker>("/api/lab/samples/tracker", { query: q(s), signal })

export const getSamplesRejected = (s: SamplesQuery, signal?: AbortSignal) => api.get<ApiRejections>("/api/lab/samples/rejected", { query: q(s), signal })

export const callNextPatient = () => api.post<{ data: ApiCalled | null }>("/api/lab/queue/call-next", {})

export const scanSample = (barcode: string) => api.post<{ data: ApiScan }>("/api/lab/samples/scan", { barcode })

export const receiveSampleAnyway = (barcode: string, note: string) =>
  api.post<{ data: ApiScan }>(`/api/lab/samples/${encodeURIComponent(barcode)}/receive`, { note })

export const rejectTube = (no: string, tubeNo: number, body: RejectTubeInput) =>
  api.post<{ data: ApiRejectedTube }>(`/api/lab/orders/${encodeURIComponent(no)}/tubes/${tubeNo}/reject`, body)
