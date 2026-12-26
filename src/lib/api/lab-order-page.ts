import { api } from "./client.ts"
import type { ApiRejectReason, ApiTubeState } from "./lab-samples.ts"
import type { ApiLabTube } from "./lab-tests.ts"
import type { ApiWorklistStatus } from "./lab-worklist.ts"

/** Lab > Order > Results (LAB-06): shape and call of /api/lab/orders/{no} (docs/api/lab-order-results.md in the API repo). */
export type ApiOrderStep = "ordered" | "collected" | "received" | "resulted" | "validated" | "released"
export type ApiOrderTestState = "waiting" | "analyzer" | "draft" | "validate" | "released" | "cancelled"
export type ApiResultFlag = "H" | "L" | "C"

/** One value of a submitted test, as it was saved: the limits are the patient's own (both null: no range matched). */
export type ApiOrderResult = {
  key: string
  name_en: string
  name_ar: string
  value: number | null
  unit: string | null
  decimals: number
  ref_low: number | null
  ref_high: number | null
  flag: ApiResultFlag | null
  delta_pct: number | null
  previous: { value: number; date: string | null } | null
  /** When the call about a critical value was logged; null without one, or for a reader who sees released results only. */
  called_at: string | null
  trend: "up" | "down" | null
}

/** One field of the entry form (LAB-08): the limits and the previous value are for this patient, so the flag can be shown while typing. */
export type ApiEntryAnalyte = {
  key: string
  name_en: string
  name_ar: string
  unit: string | null
  decimals: number
  ref_low: number | null
  ref_high: number | null
  crit_low: number | null
  crit_high: number | null
  /** A change over this percent from the previous value is a delta. */
  delta_pct: number | null
  previous: { value: number; date: string | null } | null
  value: number | null
  manual: boolean
  instrument: string | null
}

/** No analytes: the test has a text or a positive/negative result, which has no field on the screen yet. */
export type ApiOrderEntry = { tube: { no: number; type: ApiLabTube; barcode: string }; comment: string | null; analytes: ApiEntryAnalyte[] }

export type ApiOrderPageTest = {
  code: string
  name_en: string
  name_ar: string
  state: ApiOrderTestState
  due_at: string | null
  /** A tube of this test is still to collect. */
  waiting_sample: boolean
  /** Submitted or released, but its values are not for this reader (not released to them, or never: front desk, pharmacy). No results come with it. */
  withheld: boolean
  resulted_at: string | null
  instrument: string | null
  results: ApiOrderResult[]
  /** The form with its draft, only while the test can take values and only for the lab; else null. */
  entry: ApiOrderEntry | null
}

/** A tube with what its label and the Sample tab show (LAB-07). `rack` has no screen to set it yet. */
export type ApiOrderPageTube = {
  no: number
  type: ApiLabTube
  state: ApiTubeState
  recollect_of: number | null
  barcode: string
  tests: string[]
  collected_at: string | null
  received_at: string | null
  volume_ml: number | null
  rack: string | null
  reject_reason: ApiRejectReason | null
  collected_by: { name_en: string; name_ar: string } | null
}

export type ApiOrderEventKind = "ordered" | "collected" | "received" | "analyzer" | "resulted" | "submitted" | "critical" | "validated" | "released" | "rejected" | "sent"
/** One step of the chain of custody, in time order; the first is the order itself. */
export type ApiOrderEvent = { kind: ApiOrderEventKind; at: string; by: { name_en: string; name_ar: string } | null; note: "scanned_at_reception" | "scanned_at_reception_stat" | null }

/** Null when the reader may not see clinical content. */
export type ApiOrderClinical = {
  diagnosis: { code: string; name_en: string | null; name_ar: string | null } | null
  medicines: { name_en: string; name_ar: string }[]
  allergies: string[]
  no_known_allergies: boolean
  note: string | null
}

/** Released values only; an order with none names its tests. */
export type ApiPreviousOrder = {
  no: string
  date: string
  results: { name_en: string; name_ar: string; value: number; decimals: number; unit: string | null }[]
  tests: { name_en: string; name_ar: string }[]
}

export type ApiOrderPage = {
  id: number
  no: string
  status: ApiWorklistStatus
  priority: "routine" | "stat"
  fasting: boolean
  created_at: string
  patient: { id: number; mrn: string; name_en: string; name_ar: string; initials: string; sex: "male" | "female"; age_months: number | null }
  doctor: { id: number; name_en: string; name_ar: string; ext: string | null } | null
  clinic: { name_en: string; name_ar: string } | null
  payer: { key: string; name_en: string; name_ar: string } | null
  /** The reader may work on this order; else it is of another branch and read only. */
  in_reach: boolean
  /** A sample is rejected in the session branch only. */
  in_session_branch: boolean
  /** Who a critical call may be about, the ordering doctor first; null when no call is open or the reader may not log one. */
  call_doctors: { id: number; name_en: string; name_ar: string }[] | null
  steps: Record<ApiOrderStep, string | null>
  tubes: ApiOrderPageTube[]
  events: ApiOrderEvent[]
  tests: ApiOrderPageTest[]
  clinical: ApiOrderClinical | null
  previous: ApiPreviousOrder[]
}

export const getLabOrderPage = (no: string, signal?: AbortSignal) => api.get<{ data: ApiOrderPage }>(`/api/lab/orders/${encodeURIComponent(no)}`, { signal })

/** Lab > Order > Sample (LAB-07): asks for the labels of the tubes in use. `printed` stays false until a label printer is connected. */
export const printOrderLabels = (no: string) =>
  api.post<{ data: { order_no: string; labels: number; printed: boolean } }>(`/api/lab/orders/${encodeURIComponent(no)}/labels/print`)

export type ApiEntryBody = { values: { key: string; value: number | null }[]; comment: string | null }
export type ApiEntrySaved = { no: string; order_status: ApiWorklistStatus; code: string; state: ApiOrderTestState; resulted_at: string | null; missing: number }

const testPath = (no: string, code: string) => `/api/lab/orders/${encodeURIComponent(no)}/tests/${encodeURIComponent(code)}`

/** Lab > Order > Enter results (LAB-08): docs/api/lab-result-entry.md in the API repo. The server works out the flags itself. */
export const saveLabResultDraft = (no: string, code: string, body: ApiEntryBody) => api.put<{ data: ApiEntrySaved }>(`${testPath(no, code)}/results`, body)
export const submitLabResults = (no: string, code: string, body: ApiEntryBody) => api.post<{ data: ApiEntrySaved }>(`${testPath(no, code)}/submit`, body)

export type ApiCallHow = "phone" | "in_person" | "secure_message"
/** `resulted_at` is what the person saw: a value that changed meanwhile is refused. `time` is "HH:MM" in Riyadh. */
export type ApiCriticalCallBody = { test: string; analyte: string; resulted_at: string; spoke_to: number; how: ApiCallHow; time: string; read_back: boolean; instruction: string | null }
export type ApiReleaseBody = { tests: { code: string; resulted_at: string }[]; in_patient_app: boolean; comment: string | null }

/** Lab > Order > Log critical call, and Validate and release (LAB-06): docs/api/lab-release.md in the API repo. */
export const logCriticalCall = (no: string, body: ApiCriticalCallBody) =>
  api.post<{ data: { order_no: string; called_at: string; minutes: number } }>(`/api/lab/orders/${encodeURIComponent(no)}/critical-calls`, body)
export const releaseLabResults = (no: string, body: ApiReleaseBody) =>
  api.post<{ data: { order_no: string; status: ApiWorklistStatus; tests: string[]; released_at: string } }>(`/api/lab/orders/${encodeURIComponent(no)}/release`, body)
