import { api } from "./client.ts"
import type { ApiLabTube } from "./lab-tests.ts"

/** Lab > New lab order (LAB-02): shapes and calls of the order form (docs/api/lab-order.md in the API repo). */

export type ApiLabOrderPatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  sex: "male" | "female"
  age_months: number | null
  payer: { key: string; name_en: string; name_ar: string } | null
  /** True when this branch's lab has ordered for the patient before (those come first). */
  had_lab_order: boolean
  /** ICD-10 code of the patient's latest lab order here, or null. */
  last_diagnosis: string | null
}

export type ApiLabOrderTest = {
  id: number
  code: string
  name_en: string
  name_ar: string
  section: string
  tube: ApiLabTube
  volume_ml: number
  price_sar: number
  fasting_required: boolean
}

export type ApiLabPanel = { key: string; name_en: string; name_ar: string; tests: ApiLabOrderTest[] }

export type ApiDiagnosis = { code: string; name_en: string; name_ar: string }

export type NewLabOrderInput = {
  patient_id: number
  test_ids: number[]
  priority: "routine" | "stat"
  diagnosis_icd10: string
  fasting: boolean
  note: string | null
  place: "room" | "clinic" | "home"
}

export type ApiLabOrderCreated = {
  id: number
  no: string
  patient_id: number
  status: string
  priority: "routine" | "stat"
  place: "room" | "clinic" | "home"
  /** Collection-queue ticket (lab room only). */
  ticket: string | null
  fasting: boolean
  diagnosis_icd10: string
  visit_id: number | null
  tests_count: number
  total_sar: number
  tubes: { no: number; type: ApiLabTube; volume_ml: number | null }[]
  created_at: string
}

export const searchLabOrderPatients = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiLabOrderPatient[] }>("/api/lab/order-patients", { query: { q: q.trim() || undefined }, signal })

export const pickLabTests = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiLabOrderTest[] }>("/api/lab/tests", { query: { active: 1, search: q.trim() || undefined }, signal })

/** `meta.is_doctor` is false when the user is no doctor of this branch: Create would answer 422 `doctor_required`. */
export const listLabPanels = (signal?: AbortSignal) => api.get<{ data: ApiLabPanel[]; meta: { is_doctor: boolean } }>("/api/lab/panels", { signal })

export const searchDiagnoses = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDiagnosis[] }>("/api/lab/icd10", { query: { q: q.trim() || undefined }, signal })

export const createLabOrder = (body: NewLabOrderInput) => api.post<{ data: ApiLabOrderCreated }>("/api/lab/orders", body)
