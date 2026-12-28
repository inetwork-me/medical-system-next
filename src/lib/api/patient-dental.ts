import { api } from "./client.ts"

/**
 * Patients > Dental chart (PWS-01), treatment plan (PWS-02), gum chart (PWS-03) and Dental tab (PAT-09): shapes and calls of /api/patients/{id}/dental
 * (docs/api/patient-dental-chart.md and patient-dental-plan.md in the API repo).
 */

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
export type ApiDentalHistory = { data: ApiDentalHistoryRow[]; meta: { has_more: boolean; total: number; visits: number; since: string | null } }

export type DentalToothInput = {
  surfaces: ApiDentalSurface[]
  condition: ApiDentalCondition | null
  treatment: string | null
  status: ApiDentalStatus
  note: string | null
}

const base = (patient: string) => `/api/patients/${encodeURIComponent(patient)}/dental`

/** The chart, for the chart page and the 3D view (PWS-04). `view` only says in the audit entry which page read it. */
export const getPatientDental = (patient: string, view: "chart" | "3d" = "chart", signal?: AbortSignal) =>
  api.get<{ data: ApiDentalChart; meta: { can_edit: boolean } }>(base(patient), { query: { view }, signal })

/** The client's procedures for the treatment field. */
export const getDentalProcedures = (signal?: AbortSignal) => api.get<{ data: ApiDentalProcedure[] }>("/api/lookups/dental-procedures", { signal })

/** "Update plan" on one tooth; the answer is the whole chart. */
export const updateDentalTooth = (patient: string, fdi: number, body: DentalToothInput) => api.put<{ data: ApiDentalChart }>(`${base(patient)}/teeth/${fdi}`, body)

export function uploadDentalXrays(patient: string, fdi: number, files: File[]) {
  const form = new FormData()
  files.forEach((f, i) => form.append(`files[${i}]`, f))
  return api.upload<{ data: ApiDentalXray[] }>(`${base(patient)}/teeth/${fdi}/xrays`, form)
}

/** The image from the signed-in session: the small copy for the panel, or the full one (audited as opened). */
export const fetchDentalXray = (patient: string, id: number, size: "thumb" | "full", signal?: AbortSignal) => api.blob(`${base(patient)}/xrays/${id}`, { query: { size }, signal })

export const saveDentalChart = (patient: string) => api.post<{ data: { saved_at: string } }>(`${base(patient)}/save`)

/** The browser prints the page; the API keeps the audit entry. `advice` is the gum health card alone. */
export const recordDentalPrint = (patient: string, page: "chart" | "3d" | "plan" | "gums" | "advice" = "chart") => api.post<void>(`${base(patient)}/prints`, { page })

export const getDentalHistory = (patient: string, signal?: AbortSignal) => api.get<ApiDentalHistory>(`${base(patient)}/history`, { signal })

/** "Show more" on the Dental tab: the 20 changes older than `before`, the id of the last row on the screen. */
export const getOlderDentalHistory = (patient: string, before: number, signal?: AbortSignal) =>
  api.get<ApiDentalHistory>(`${base(patient)}/history`, { query: { before }, signal })

/* ---------------------------------------------------------------- treatment plan (PWS-02) */

export type ApiDentalPreApprovalStep = "prepared" | "xrays" | "sent" | "decision"

/** The request for the work that needs an approval. `items` are plan row ids; the server picks everything from the plan. */
export type ApiDentalPreApproval = {
  items: number[]
  teeth: number[]
  amount: number
  diagnoses: { code: string; name_en: string; name_ar: string }[]
  attachments: { xrays: number; chart: boolean; note: boolean }
  steps: { key: ApiDentalPreApprovalStep; at: string | null }[]
  current: ApiDentalPreApprovalStep
  status: "pending" | "approved" | "declined"
  notify_guardian: boolean
}

/** The consent for this version of the plan. Under 18 the guardian signs; null when the patient file has none. */
export type ApiDentalConsent = {
  status: "unsigned" | "sent" | "signed"
  minor: boolean
  guardian: { name: string; relation_en: string; relation_ar: string } | null
  link_sent_at: string | null
  signed_at: string | null
  pin_required: boolean
}

export type ApiDentalPlan = Omit<ApiDentalChart, "insurance"> & {
  insurance: ApiDentalInsurance & { policy: string | null; annual_limit: number | null; used: number | null }
  /** Fingerprint of the plan rows, sent back with every write. Null: no chart yet. */
  version: string | null
  pre_approval: ApiDentalPreApproval | null
  consent: ApiDentalConsent
}

export const getDentalPlan = (patient: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDentalPlan; meta: { can_edit: boolean } }>(base(patient), { query: { view: "plan" }, signal })

/** The writes take one `key` per press of the button; a repeat with the same key changes nothing. */
export const sendDentalPreApproval = (patient: string, body: { key: string; version: string; notify_guardian: boolean }) =>
  api.post<{ data: ApiDentalPlan }>(`${base(patient)}/pre-approvals`, body)

export const requestDentalConsent = (patient: string, body: { key: string; version: string }) => api.post<{ data: ApiDentalPlan }>(`${base(patient)}/consent/request`, body)

/** "Sign on this device": the drawn signature as a PNG, and the clinic member's PIN when the clinic asks for one. */
export function signDentalConsent(patient: string, body: { key: string; version: string; signature: Blob; pin: string | null }) {
  const form = new FormData()
  form.append("key", body.key)
  form.append("version", body.version)
  form.append("signature", body.signature, "signature.png")
  if (body.pin) form.append("pin", body.pin)
  return api.upload<{ data: ApiDentalPlan }>(`${base(patient)}/consent/sign`, form)
}

/* ---------------------------------------------------------------- the Dental tab of the file (PAT-09) */

/** The whole tab in one answer. `history.rows` holds the newest 20 changes; getOlderDentalHistory gives the next ones. */
export type ApiDentalTab = Pick<ApiDentalChart, "started" | "teeth" | "plan" | "insurance"> & {
  pre_approval: Pick<ApiDentalPreApproval, "teeth" | "steps" | "current" | "status"> | null
  history: { rows: ApiDentalHistoryRow[] } & ApiDentalHistory["meta"]
}

export const getDentalTab = (patient: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDentalTab; meta: { can_edit: boolean } }>(base(patient), { query: { view: "tab" }, signal })

/* ---------------------------------------------------------------- gum chart (PWS-03) */

export type ApiDentalGumTooth = {
  fdi: number
  /** Pocket depth in mm and bleeding at the three sites. */
  depth: [number, number, number]
  bleeding: [boolean, boolean, boolean]
  recession: number
  mobility: number
}

/** A figure nothing was measured for is null. */
export type ApiDentalGums = {
  /** False: the patient has no dental chart. */
  started: boolean
  /** Teeth the patient no longer has. */
  missing: number[]
  teeth: ApiDentalGumTooth[]
  measured_today: boolean
  summary: { avg_depth: number | null; deep_sites: number | null; bleeding_pct: number | null; plaque_pct: number | null }
  /** The months are counted from today by the server; null for a day that has passed. */
  health: { risk: "low" | "moderate" | "high" | null; next_cleaning: string | null; next_cleaning_months: number | null }
}

export const getDentalGums = (patient: string, signal?: AbortSignal) => api.get<{ data: ApiDentalGums; meta: { can_edit: boolean } }>(`${base(patient)}/gums`, { signal })
