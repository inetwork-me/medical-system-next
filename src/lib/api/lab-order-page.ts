import { api } from "./client.ts"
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

export type ApiOrderPageTube = { no: number; type: ApiLabTube; state: string; recollect_of: number | null; collected_at: string | null; received_at: string | null }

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
  doctor: { name_en: string; name_ar: string } | null
  clinic: { name_en: string; name_ar: string } | null
  payer: { key: string; name_en: string; name_ar: string } | null
  steps: Record<ApiOrderStep, string | null>
  tubes: ApiOrderPageTube[]
  tests: ApiOrderPageTest[]
  clinical: ApiOrderClinical | null
  previous: ApiPreviousOrder[]
}

export const getLabOrderPage = (no: string, signal?: AbortSignal) => api.get<{ data: ApiOrderPage }>(`/api/lab/orders/${encodeURIComponent(no)}`, { signal })

export type ApiEntryBody = { values: { key: string; value: number | null }[]; comment: string | null }
export type ApiEntrySaved = { no: string; order_status: ApiWorklistStatus; code: string; state: ApiOrderTestState; resulted_at: string | null; missing: number }

const testPath = (no: string, code: string) => `/api/lab/orders/${encodeURIComponent(no)}/tests/${encodeURIComponent(code)}`

/** Lab > Order > Enter results (LAB-08): docs/api/lab-result-entry.md in the API repo. The server works out the flags itself. */
export const saveLabResultDraft = (no: string, code: string, body: ApiEntryBody) => api.put<{ data: ApiEntrySaved }>(`${testPath(no, code)}/results`, body)
export const submitLabResults = (no: string, code: string, body: ApiEntryBody) => api.post<{ data: ApiEntrySaved }>(`${testPath(no, code)}/submit`, body)
