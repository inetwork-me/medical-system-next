import { api } from "./client.ts"
import type { ApiImagingModality } from "./imaging-exams.ts"
import type { ApiImagingEarlierReport, ApiImagingFlag, ApiImagingReportPage, ApiImagingStep } from "./imaging-report.ts"
import type { ApiImagingExamStatus, ApiImagingName } from "./imaging-worklist.ts"

/** Imaging > Order (IMG-06): docs/api/imaging-exam.md in the API repo. It is patient data: never store or log it. */

export type ApiImagingCallHow = "phone" | "in_person" | "secure_message"
export type ApiImagingRescanReason = "moved" | "position" | "prep" | "metal" | "side"
export type ApiImagingPerson = { name_en: string; name_ar: string | null }

export type ApiImagingOrderSection = {
  key: string
  group_en: string | null
  group_ar: string | null
  /** Null for the one field of a free-text report. */
  name_en: string | null
  name_ar: string | null
  finding: string | null
  place: string | null
  flag: ApiImagingFlag
  unit: string | null
  normal_en: string | null
  normal_ar: string | null
  /** What the last signed report of the same exam said here. */
  previous: string | null
}

export type ApiImagingAddendum = { id: number; text: string; critical: boolean; signed_at: string; signed_by: ApiImagingPerson | null }

export type ApiImagingOrderReport = {
  version: number
  lock_version: number
  state: "to_sign" | "signed"
  impression: string | null
  signed_at: string | null
  signed_by: ApiImagingPerson | null
  sections: ApiImagingOrderSection[]
  addenda: ApiImagingAddendum[]
}

export type ApiImagingPageExam = ApiImagingName & {
  exam_no: string
  modality: ApiImagingModality
  contrast: boolean
  status: ApiImagingExamStatus
  due_scan_at: string | null
  due_report_at: string | null
  started_at: string | null
  scanned_at: string | null
  images_count: number | null
  scanner: (ApiImagingName & { code: string; model: string | null; is_partner: boolean }) | null
  invoiced: boolean
  /** It waits for the signature. */
  ready: boolean
  can: { start: boolean; write: boolean; rescan: boolean; cancel: boolean; addendum: boolean }
  /** Null when there is nothing to show, or this reader may not see it. */
  report: ApiImagingOrderReport | null
}

export type ApiImagingOrderCritical = {
  total: number
  uncalled: number
  called_at: string | null
  /** The earliest finding nobody called in. */
  next: { id: number; exam_no: string | null; text: string; found_at: string; call_by: string } | null
}

export type ApiImagingOrderPage = {
  order: Omit<ApiImagingReportPage["order"], "doctor"> & {
    doctor: (ApiImagingName & { ext: string | null }) | null
    ordered_at: string | null
    /** How many of the exams that are not cancelled reached each step. */
    progress: Record<Exclude<ApiImagingStep, "ordered"> | "total", number>
  }
  exams: ApiImagingPageExam[]
  critical: ApiImagingOrderCritical | null
  /** Who the call can be about, the ordering doctor first; only when there is a call to log. */
  doctors: (ApiImagingName & { id: number })[] | null
  clinical: ApiImagingReportPage["clinical"]
  previous: ApiImagingEarlierReport[] | null
  /** Whether the patient's file has a mobile and an email, never which; null when this user cannot sign the order now. */
  reach: { mobile: boolean; email: boolean } | null
  pin_required: boolean
  can: { log_call: boolean; sign: boolean; send: boolean; prep: boolean }
}

export type ApiImagingCallInput = { finding_id: number; spoke_to: number; how: ApiImagingCallHow; time: string; read_back: true; instruction: string | null }
export type ApiImagingSignInput = { request_key: string; exams: { exam_no: string; version: number; lock_version: number }[]; note: string | null; channels: "printed"[]; pin: string | null }
export type ApiImagingAddendumInput = { request_key: string; reason: string; text: string; critical: boolean; pin: string | null }

const orderPath = (no: string) => `/api/imaging/orders/${encodeURIComponent(no)}`
const examPath = (examNo: string) => `/api/imaging/order-exams/${encodeURIComponent(examNo)}`

export const getImagingOrderPage = (no: string, signal?: AbortSignal) => api.get<{ data: ApiImagingOrderPage }>(orderPath(no), { signal })

export const logImagingCriticalCall = (no: string, input: ApiImagingCallInput) => api.post<{ data: { minutes: number } }>(`${orderPath(no)}/critical-calls`, input)

export const requestImagingRescan = (examNo: string, input: { reason: ApiImagingRescanReason; now: boolean; tell: boolean }) =>
  api.post<{ data: { exam_no: string; status: ApiImagingExamStatus } }>(`${examPath(examNo)}/rescan`, input)

export const cancelImagingExam = (examNo: string, reason: string) => api.post<{ data: { exam_no: string; status: ApiImagingExamStatus; invoiced: boolean } }>(`${examPath(examNo)}/cancel`, { reason })

export const signImagingReports = (no: string, input: ApiImagingSignInput) => api.post<{ data: { exam_nos: string[]; signed_at: string } }>(`${orderPath(no)}/sign`, input)

export const addImagingAddendum = (examNo: string, input: ApiImagingAddendumInput) => api.post<{ data: { exam_no: string; signed_at: string } }>(`${examPath(examNo)}/addenda`, input)

export const sendImagingReports = (no: string, input: { request_key: string; channels: ("doctor" | "printed")[]; language?: "both" | "ar" | "en" }) => api.post<{ data: { channels: string[] } }>(`${orderPath(no)}/send`, input)
