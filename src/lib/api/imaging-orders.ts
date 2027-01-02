import { api } from "./client.ts"
import type { ApiImagingModality, ApiImagingPrepTone } from "./imaging-exams.ts"
import type { ApiDiagnosis } from "./lab-orders.ts"

/** Imaging > New scan order (IMG-02): shapes and calls of the order form (docs/api/imaging-order.md in the API repo). */

export type ApiImagingSide = "left" | "right" | "both"
export type ApiImagingPayer = { key: string; name_en: string; name_ar: string }

export type ApiImagingOrderPatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  sex: "male" | "female"
  age_months: number | null
  payer: ApiImagingPayer | null
  /** ICD-10 code of the patient's latest scan order here, or null. */
  last_diagnosis: string | null
}

export type ApiImagingOrderExam = {
  id: number
  code: string
  name_en: string
  name_ar: string
  modality: ApiImagingModality
  contrast: boolean
  /** The body part has two sides: the order must say which. */
  has_side: boolean
  needs_safety_form: boolean
  prep_en: string | null
  prep_ar: string | null
  prep_tone: ApiImagingPrepTone
  /** Cash price before VAT; null when Billing is off or there is no price. */
  price_sar: number | null
  /** The scanners of this branch that can do it, without the partner centre. */
  scanner_ids: number[]
  to_partner: boolean
  /** Who the exam is for; empty means everyone. */
  groups: { sex: "male" | "female" | null; from_years: number; to_years: number | null }[]
}

export type ApiImagingOrderScanner = { id: number; code: string; modality: ApiImagingModality | null; partner: boolean }

export type ApiImagingOrderExamPick = { data: ApiImagingOrderExam[]; meta: { scanners: ApiImagingOrderScanner[]; billing: boolean } }

export type ApiImagingOrderWarning = { kind: "weight"; limit_kg: number } | { kind: "repeat"; days_ago: number; limit_days: number } | { kind: "sedation"; under_years: number }

export type ApiImagingOrderMoney = {
  /** With VAT. The amounts are null when one of the exams has no price. */
  total_sar: number | null
  vat_sar: number | null
  covers_sar: number | null
  pays_sar: number | null
  payer: ApiImagingPayer | null
  needs_approval: boolean
}

export type ApiImagingOrderCheck = {
  conditions: string[]
  exams: { exam_id: number; fits: boolean; warnings: ApiImagingOrderWarning[] }[]
  /** Null when Billing is off at the branch. */
  money: ApiImagingOrderMoney | null
}

export type ApiImagingOrderInput = {
  /** One per order, kept over every retry: the server makes one order of it. */
  request_key: string
  patient_id: number
  exams: { exam_id: number; side: ApiImagingSide | null }[]
  priority: "routine" | "stat"
  diagnosis_icd10: string
  note: string | null
  scanner_id: number | null
}

export type ApiImagingOrderCreated = {
  no: string
  patient_id: number
  visit_id: number | null
  priority: "routine" | "stat"
  status: string
  expires_at: string
  exams: { no: string; scanner: string | null; partner: boolean }[]
  created_at: string
}

export const searchImagingOrderPatients = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiImagingOrderPatient[] }>("/api/imaging/order-patients", { query: { q: q.trim() || undefined }, signal })

export const pickImagingExams = (type: ApiImagingModality, q: string, signal?: AbortSignal) =>
  api.get<ApiImagingOrderExamPick>("/api/imaging/exams", { query: { active: 1, type, search: q.trim() || undefined }, signal })

/** `meta.is_doctor` is false when the user is no doctor of this branch: Create would answer 422 `doctor_required`. */
export const searchImagingDiagnoses = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDiagnosis[]; meta: { is_doctor: boolean } }>("/api/imaging/icd10", { query: { q: q.trim() || undefined }, signal })

/** `exam_ids` has an id twice when left and right are ordered apart; empty asks for the conditions only. */
export const checkImagingOrder = (body: { patient_id: number; exam_ids: number[] }, signal?: AbortSignal) => api.post<{ data: ApiImagingOrderCheck }>("/api/imaging/orders/check", body, { signal })

/** 422 `doctor_required` when the user is no doctor of this branch; `not_orderable`, `side_required`, `not_for_patient` for an exam. */
export const createImagingOrder = (body: ApiImagingOrderInput) => api.post<{ data: ApiImagingOrderCreated }>("/api/imaging/orders", body)
