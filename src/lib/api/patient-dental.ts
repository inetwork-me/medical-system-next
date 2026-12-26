import { api } from "./client.ts"

/** Patients > Dental chart (PWS-01): shapes and calls of /api/patients/{id}/dental (docs/api/patient-dental-chart.md in the API repo). */

export type ApiDentalSurface = "M" | "O" | "D" | "B" | "L"
export type ApiDentalSurfaceState = "decay" | "existing" | "done"
export type ApiDentalCondition = "decay" | "filling" | "crown" | "rootCanal" | "extraction" | "implant" | "sealant" | "fracture" | "bridge" | "missing"
export type ApiDentalMark = "crown" | "rootCanal" | "implant" | "bridge" | "sealant" | "fracture"
export type ApiDentalStatus = "existing" | "planned" | "done"

/** One tooth by its FDI number. A tooth that is not listed is healthy. */
export type ApiDentalTooth = {
  fdi: number
  state: "missing" | "unerupted" | null
  condition: ApiDentalCondition | null
  surfaces: Partial<Record<ApiDentalSurface, ApiDentalSurfaceState>>
  planned: boolean
  marks: ApiDentalMark[]
  note: string | null
}

/** A treatment plan row. The names, the fee and the insurer's share are the ones it was added with. */
export type ApiDentalPlanItem = {
  id: number
  phase: "urgent" | "restore" | "prevent" | "today"
  teeth: number[]
  cdt: string
  name_en: string
  name_ar: string
  fee: number
  coverage_pct: number
  insurance_status: "pending" | "covered" | "claimSent" | "selfPay"
  status: "planned" | "done"
  done_today: boolean
}

export type ApiDentalInsurance = {
  insured: boolean
  name_en: string | null
  name_ar: string | null
  short_en: string | null
  short_ar: string | null
  class: string | null
}

export type ApiDentalXray = { id: number; fdi: number; name: string; uploaded_at: string }

export type ApiDentalChart = {
  /** False: the patient has no chart yet, `teeth` is the blank one. */
  started: boolean
  saved_at: string | null
  teeth: ApiDentalTooth[]
  plan: ApiDentalPlanItem[]
  insurance: ApiDentalInsurance
  xrays: ApiDentalXray[]
}

export type ApiDentalProcedure = {
  cdt: string
  name_en: string
  name_ar: string
  fee: number
  coverage_pct: number
  pre_approval: boolean
  mark: ApiDentalMark | null
  condition: ApiDentalCondition | null
}

export type ApiDentalHistoryRow = {
  id: number
  date: string
  fdi: number
  procedure: { name_en: string; name_ar: string } | null
  condition: ApiDentalCondition | null
  surfaces: ApiDentalSurface[]
  status: ApiDentalStatus
  by: { name_en: string; name_ar: string }
}

/** `rows` holds the newest changes; `visits` is the number of days with a change and `since` the first of them. */
export type ApiDentalHistory = { data: ApiDentalHistoryRow[]; meta: { total: number; visits: number; since: string | null } }

export type DentalToothInput = {
  surfaces: ApiDentalSurface[]
  condition: ApiDentalCondition | null
  treatment: string | null
  status: ApiDentalStatus
  note: string | null
}

const base = (patient: string) => `/api/patients/${encodeURIComponent(patient)}/dental`

export const getPatientDental = (patient: string, signal?: AbortSignal) => api.get<{ data: ApiDentalChart; meta: { can_edit: boolean } }>(base(patient), { signal })

/** The client's procedures for the treatment field. */
export const getDentalProcedures = (signal?: AbortSignal) => api.get<{ data: ApiDentalProcedure[] }>("/api/lookups/dental-procedures", { signal })

/** "Update plan" on one tooth; the answer is the whole chart. */
export const updateDentalTooth = (patient: string, fdi: number, body: DentalToothInput) => api.put<{ data: ApiDentalChart }>(`${base(patient)}/teeth/${fdi}`, { body })

export function uploadDentalXrays(patient: string, fdi: number, files: File[]) {
  const form = new FormData()
  files.forEach((f, i) => form.append(`files[${i}]`, f))
  return api.upload<{ data: ApiDentalXray[] }>(`${base(patient)}/teeth/${fdi}/xrays`, form)
}

/** The image from the signed-in session: the small copy for the panel, or the full one (audited as opened). */
export const fetchDentalXray = (patient: string, id: number, size: "thumb" | "full", signal?: AbortSignal) => api.blob(`${base(patient)}/xrays/${id}`, { query: { size }, signal })

export const saveDentalChart = (patient: string) => api.post<{ data: { saved_at: string } }>(`${base(patient)}/save`)

/** The browser prints the page; the API keeps the audit entry. */
export const recordDentalPrint = (patient: string) => api.post<void>(`${base(patient)}/prints`)

export const getDentalHistory = (patient: string, signal?: AbortSignal) => api.get<ApiDentalHistory>(`${base(patient)}/history`, { signal })
