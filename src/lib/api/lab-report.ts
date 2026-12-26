import { api } from "./client.ts"
import type { ApiResultFlag } from "./lab-order-page.ts"

/** Lab > Order > Report (LAB-09): shapes and calls of docs/api/lab-order-report.md in the API repo. Released results only. */
type Named = { name_en: string; name_ar: string }

export type ApiLabReportResult = Named & { key: string; value: number | null; unit: string | null; decimals: number; ref_low: number | null; ref_high: number | null; flag: ApiResultFlag | null }
export type ApiLabReportTest = Named & { code: string; results: ApiLabReportResult[] }

export type ApiLabReport = {
  order_no: string
  /** Every test of the order is on the report; else it is preliminary. */
  final: boolean
  /** The reader follows orders without their values: no test comes with the report. */
  withheld: boolean
  /** How many tests of the order are released. */
  released: number
  lab: Named & { city_en: string | null; city_ar: string | null; phone: string | null }
  patient: Named & { mrn: string; sex: "male" | "female"; age_months: number | null }
  doctor: Named | null
  collected_at: string | null
  tests: ApiLabReportTest[]
  calls: (Named & { value: number | null; decimals: number; doctor: Named | null; at: string })[]
  received_notes: string[]
  comments: string[]
  validated_by: (Named & { title_en: string | null; title_ar: string | null })[]
  /** Whether the patient's file has a mobile and an email; null for who may not send this report. */
  reach: { mobile: boolean; email: boolean } | null
}

export type ApiLabReportLang = "both" | "ar" | "en"
export type ApiLabHandOver = "either" | "guardian" | "patient"
/** `client_key` is made once per send: the same key again returns the first send. */
export type ApiLabSendBody = { client_key: string; channels: "printed"[]; language: ApiLabReportLang; copies: number; hand_over: ApiLabHandOver }
export type ApiLabSent = { send: { channels: "printed"[]; language: ApiLabReportLang; copies: number; hand_over: ApiLabHandOver; sent_at: string }; report: ApiLabReport }

const orderPath = (no: string) => `/api/lab/orders/${encodeURIComponent(no)}`

export const getLabReport = (no: string, signal?: AbortSignal) => api.get<{ data: ApiLabReport }>(`${orderPath(no)}/report`, { signal })
/** Records the download, then gives the report to draw. */
export const downloadLabReport = (no: string) => api.post<{ data: ApiLabReport }>(`${orderPath(no)}/report/download`)
export const sendLabReport = (no: string, body: ApiLabSendBody) => api.post<{ data: ApiLabSent }>(`${orderPath(no)}/send`, body)
