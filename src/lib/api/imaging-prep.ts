import { api } from "./client.ts"
import type { ApiImagingOrderExam, ApiImagingOrderPage, ApiImagingPerson, ApiImagingRescanReason } from "./imaging-order-page.ts"

/** Imaging > Order > Prep and scan (IMG-07): docs/api/imaging-prep.md in the API repo. It is patient data: never store or log it. */

export type ApiImagingPrepScan = {
  no: number
  started_at: string
  ended_at: string | null
  by: ApiImagingPerson | null
  scanner: ApiImagingOrderExam["scanner"]
  /** Null when nothing was entered. */
  images_count: number | null
  dose_msv: number | null
  /** Why this scan had to be made again. */
  rescan_reason: ApiImagingRescanReason | null
}

export type ApiImagingPrepExam = { exam_no: string; prep_en: string | null; prep_ar: string | null; needs_safety_form: boolean; scans: ApiImagingPrepScan[] }

export type ApiImagingCheckKind = "identifiers" | "pregnancy" | "kidney" | "allergy"
export type ApiImagingCheckState = "ok" | "passed" | "pending" | "not_asked" | "not_needed" | "none_on_file"
export type ApiImagingCheckAnswer = {
  exam_nos: string[]
  state: ApiImagingCheckState
  /** The eGFR of the kidney check. */
  value: string | null
  by: ApiImagingPerson | null
  at: string | null
  reason: string | null
}

export type ApiImagingTimelineKind =
  | "ordered"
  | "checked_in"
  | "metal"
  | "pregnancy"
  | "allergy"
  | "started"
  | "contrast"
  | "scanned"
  | "dose"
  | "reported"
  | "submitted"
  | "critical"
  | "signed"
  | "sent"
  | "rescan"

export type ApiImagingTimelineLine = {
  kind: ApiImagingTimelineKind
  at: string
  by: ApiImagingPerson | null
  exam_nos: string[]
  dose_msv: number | null
  agent: string | null
  ml: number | null
  reaction: boolean
  reaction_note: string | null
  /** A rescan reason code, or the words of the radiologist who passed a check. */
  reason: string | null
  passed: boolean
}

export type ApiImagingPrepPage = ApiImagingOrderPage & {
  prep: { exams: ApiImagingPrepExam[]; checks: { kind: ApiImagingCheckKind; answers: ApiImagingCheckAnswer[] }[]; timeline: ApiImagingTimelineLine[] }
}

const prepPath = (no: string) => `/api/imaging/orders/${encodeURIComponent(no)}/prep`

export const getImagingPrepPage = (no: string, signal?: AbortSignal) => api.get<{ data: ApiImagingPrepPage }>(prepPath(no), { signal })

/** The browser prints the sheet; this records that it was printed. */
export const markImagingPrepPrinted = (no: string) => api.post<void>(`${prepPath(no)}/print`, {})
