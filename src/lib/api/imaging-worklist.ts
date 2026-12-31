import { api } from "./client.ts"
import { queuedExport } from "./queued-export.ts"

/** Imaging > Worklist (IMG-03): shapes and calls of the list, check-in and the start and end of a scan (docs/api/imaging-worklist.md in the API repo). */

export type ApiImagingWorklistStatus = "rescan" | "to_sign" | "to_report" | "to_scan" | "reported" | "cancelled"
export type ApiImagingWorklistFilter = "all" | "to_scan" | "to_report" | "to_sign" | "reported"
export type ApiImagingExamStatus = "ordered" | "checked_in" | "scanning" | "to_report" | "to_sign" | "reported" | "rescan" | "cancelled"
export type ApiImagingLineKind = "waiting" | "scanning" | "not_here" | "to_report" | "rescan" | "to_sign" | "sent" | "none"

export type ApiImagingName = { name_en: string; name_ar: string }

export type ApiImagingPatient = ApiImagingName & {
  id: number
  mrn: string
  initials: string
  sex: "male" | "female"
  age_months: number | null
}

export type ApiImagingWorklistSummary = {
  date: string
  /** `reading`: the orders of the reading list, the number on its tab. */
  counts: Record<ApiImagingWorklistFilter | "reading", number>
  /** Against the same weekday of last week; null when that day had none. */
  change_pct: number | null
  to_scan_stat: number
  longest_wait_min: number | null
  /** Null until reports are written on the API. */
  avg_read_min: number | null
  critical: { count: number; call_by: string | null } | null
}

export type ApiImagingWorklistExam = ApiImagingName & { exam_no: string; status: ApiImagingExamStatus; contrast: boolean }

export type ApiImagingWorklistOrder = {
  no: string
  status: ApiImagingWorklistStatus
  priority: "stat" | "routine"
  patient: ApiImagingPatient
  doctor: ApiImagingName | null
  /** Every exam that is not cancelled. */
  exams: ApiImagingWorklistExam[]
  line: { kind: ApiImagingLineKind; at: string | null }
  /** `sign`: this user can sign the order now, the same rule as on the order page. */
  can: { sign: boolean }
}

export type ApiImagingWorklistPage = { data: ApiImagingWorklistOrder[]; meta: { total: number; page: number; per_page: number; last_page: number } }

export type ApiImagingWorklistQuery = { status: ApiImagingWorklistFilter; search: string; page: number; perPage: number; refresh?: boolean }

export type ApiImagingCheckInKidney = {
  /** missing: none, or too old; low: under the clinic's limit; no_limit: the clinic has set no limit yet. */
  state: "missing" | "low" | "no_limit"
  egfr: string | null
  months: number | null
  limit: number | null
  order_no: string
  /** The exams that are stopped. */
  exam_nos: string[]
  exams: ApiImagingName[]
  scanner: { code: string; model: string | null; is_partner: boolean } | null
  doctor: ApiImagingName | null
  can_order_test: boolean
}

export type ApiImagingCheckIn = {
  patient: ApiImagingPatient
  state: "open" | "held" | "already"
  at: string | null
  ticket: string | null
  priority: "stat" | "routine"
  orders: string[]
  exams: (ApiImagingName & { exam_no: string; status: ApiImagingExamStatus; needs_approval: boolean })[]
  kidney: ApiImagingCheckInKidney | null
}

export type ApiImagingCheckedIn = { data: ApiImagingCheckIn; checked_in: number }

/** The checks an exam can need before it starts. */
export type ApiImagingSafetyKind = "metal" | "mri_form" | "pregnancy" | "kidney" | "allergy"

export type ApiImagingStartExam = ApiImagingName & {
  exam_no: string
  type: string
  body_part: string | null
  contrast: boolean
  scanner_id: number | null
  scanners: { id: number; code: string; is_partner: boolean; free: boolean }[]
  needs: ApiImagingSafetyKind[]
  overridden: ApiImagingSafetyKind[]
  waits_kidney_test: boolean
}

export type ApiImagingStartSheet = {
  no: string
  priority: "stat" | "routine"
  patient: ApiImagingPatient
  exams: ApiImagingStartExam[]
  allergies: { name: string; contrast: boolean }[]
  kidney: { state: "ok" | "missing" | "low" | "no_limit"; egfr: string | null; limit: number | null } | null
  /** The signed-in user first. */
  technologists: (ApiImagingName & { id: number })[]
}

export type ApiImagingStartInput = {
  identifiers: true
  exams: { exam_no: string; scanner_id?: number }[]
  technologist_id: number
  time: string
  metal: boolean
  pregnancy: boolean
  allergy: boolean
}

export type ApiImagingDoneInput = {
  time: string
  dose_msv: number | null
  images_count: number | null
  contrast_agent: string | null
  contrast_ml: number | null
  reaction: boolean
  reaction_note: string | null
}

const orderPath = (no: string) => `/api/imaging/orders/${encodeURIComponent(no)}`
const examPath = (examNo: string) => `/api/imaging/order-exams/${encodeURIComponent(examNo)}`

export const getImagingWorklistSummary = (refresh: boolean, signal?: AbortSignal) =>
  api.get<{ data: ApiImagingWorklistSummary }>("/api/imaging/worklist/summary", { query: { refresh: refresh ? 1 : undefined }, signal })

export const listImagingWorklist = (q: ApiImagingWorklistQuery, signal?: AbortSignal) =>
  api.get<ApiImagingWorklistPage>("/api/imaging/orders", {
    query: { status: q.status === "all" ? undefined : q.status, search: q.search.trim() || undefined, page: q.page, per_page: q.perPage, refresh: q.refresh ? 1 : undefined },
    signal,
  })

/** The xlsx of the filtered list, made by the queue. Null when it takes longer than two minutes. */
export const exportImagingWorklist = (q: { status: ApiImagingWorklistFilter; search: string; locale: "en" | "ar" }, signal: AbortSignal) =>
  queuedExport("/api/imaging/orders/export", { status: q.status === "all" ? undefined : q.status, search: q.search.trim() || undefined, locale: q.locale }, signal)

export const findImagingCheckIn = (mrn: string) => api.get<{ data: ApiImagingCheckIn }>("/api/imaging/check-in", { query: { mrn } })

export const checkInImagingPatient = (mrn: string) => api.post<ApiImagingCheckedIn>("/api/imaging/check-in", { mrn })

export const orderImagingKidneyTest = (examNo: string) => api.post<ApiImagingCheckedIn & { lab_order_no: string }>(`${examPath(examNo)}/kidney-test`, {})

export const holdImagingExam = (examNo: string) => api.post<{ data: ApiImagingCheckIn; doctor_told: boolean }>(`${examPath(examNo)}/hold`, {})

export const overrideImagingSafety = (examNo: string, body: { kinds: ApiImagingSafetyKind[]; reason: string }) =>
  api.post<{ data: { exam_no: string; kinds: ApiImagingSafetyKind[] } }>(`${examPath(examNo)}/override`, body)

export const getImagingStartSheet = (no: string, signal?: AbortSignal) => api.get<{ data: ApiImagingStartSheet }>(`${orderPath(no)}/start`, { signal })

export const startImagingScan = (no: string, body: ApiImagingStartInput) => api.post<{ data: ApiImagingWorklistOrder }>(`${orderPath(no)}/start`, body)

export const finishImagingScan = (examNo: string, body: ApiImagingDoneInput) => api.post<{ data: ApiImagingWorklistOrder }>(`${examPath(examNo)}/done`, body)
