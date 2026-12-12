import { api } from "./client.ts"

/** Records > Requests for records (REC-11): shapes and calls of the list, the patient lookup, logging and releasing (docs/api/records-requests.md in the API repo). */

export type ApiRequestFilter = "open" | "week" | "released" | "rejected"
export const REQUEST_FILTERS: ApiRequestFilter[] = ["open", "week", "released", "rejected"]

export type ApiRequestFrom = "patient" | "insurer" | "court" | "hospital"
export type ApiRequestPart = "notes" | "labs" | "prescriptions" | "imaging"
export type ApiRequestPeriod = "m3" | "m6" | "m12" | "all"
export type ApiRequestPurpose = "secondOpinion" | "insurance" | "court" | "care" | "personal"
export type ApiRequestStatus = "new" | "consent" | "preparing" | "ready" | "released" | "rejected"
export type ApiReleaseVia = "link" | "printed" | "email"

export type ApiRequestPatient = { id: number; mrn: string; name_en: string; name_ar: string; gender: string | null; age: number | null; minor: boolean }

/** One row. `due_in` is the days left (negative when late) of an open request; a closed one has `closed_at` (a Riyadh date). */
export type ApiRequestRow = {
  number: string
  from: ApiRequestFrom
  patient: ApiRequestPatient | null
  asked_by: string
  purpose: ApiRequestPurpose | null
  parts: ApiRequestPart[]
  period: ApiRequestPeriod | null
  court_order: boolean
  status: ApiRequestStatus
  open: boolean
  due_at: string
  due_in: number | null
  due_soon: boolean
  closed_at: string | null
  pages: number | null
  /** The person who logged a request cannot release it (D17). */
  logged_by_me: boolean
}

export type ApiRequestCounts = { open: number; week: number; soon: number; released: number; rejected: number; all: number }

export type ApiRequestList = {
  data: ApiRequestRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiRequestCounts }
}

export type ApiRequestQuery = { filter: ApiRequestFilter; q: string }

export const listRecordsRequests = (view: ApiRequestQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiRequestList>("/api/records/requests", { query: { filter: view.filter, q: view.q || undefined, page, per_page: perPage }, signal })

/** The patient combobox of the New request dialog: at most 8 matches of the user's own scope. */
export const searchRequestPatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiRequestPatient[] }>("/api/records/requests/patients", { query: { q }, signal })

export type NewRequestInput = {
  from: ApiRequestFrom
  patient_id: number
  asked_by: string
  parts: ApiRequestPart[]
  period: ApiRequestPeriod
  purpose: ApiRequestPurpose
}

/** A form, not JSON: the one paper goes with the fields. */
export function createRecordsRequest(body: NewRequestInput, file: File) {
  const f = new FormData()
  f.append("from", body.from)
  f.append("patient_id", String(body.patient_id))
  f.append("asked_by", body.asked_by)
  body.parts.forEach((p, i) => f.append(`parts[${i}]`, p))
  f.append("period", body.period)
  f.append("purpose", body.purpose)
  f.append("file", file)
  return api.post<{ data: ApiRequestRow; meta: { counts: ApiRequestCounts } }>("/api/records/requests", f)
}

export type ReleaseInput = { via: ApiReleaseVia; expires_days?: number; send_to?: string; handed_to?: string; password_sms?: boolean }

/** `delivery` is `not_connected` when a link or an email was chosen (nothing is sent yet) and `handed` for a printed copy. */
export const releaseRecordsRequest = (number: string, body: ReleaseInput) =>
  api.post<{ data: ApiRequestRow & { delivery: "not_connected" | "handed" }; meta: { counts: ApiRequestCounts } }>(`/api/records/requests/${encodeURIComponent(number)}/release`, body)
