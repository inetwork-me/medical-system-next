import { api } from "./client.ts"
import type { ApiDiagnosis } from "./lab-orders.ts"

/** Physiotherapy > New plan of care (PHY-03): shapes and calls of docs/api/physiotherapy-new-plan.md in the API repo. */

export type ApiPhysioPlanArea = "ankle" | "back_neck" | "shoulder" | "knee" | "hip" | "neuro" | "pediatric" | "womens_health"
export type ApiPhysioPlanPayer = { key: string; name_en: string; name_ar: string }

export type ApiPhysioPlanPatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  sex: "male" | "female" | null
  age_months: number | null
  payer: ApiPhysioPlanPayer | null
  open_plans: { no: string; diagnosis_icd10: string | null }[]
}

/** A treatment of the branch's physiotherapy clinic. `price_sar` is null when Billing is off. */
export type ApiPhysioTreatment = {
  id: number
  code: string
  name_en: string
  name_ar: string
  per: "once" | "session"
  is_starter: boolean
  areas: ApiPhysioPlanArea[]
  price_sar: number | null
}

/** A therapist and the first free 45 minutes, clinic time. */
export type ApiPhysioTherapistTime = { id: number; name_en: string; name_ar: string; date: string; start: string }

export type ApiPhysioPlanOptions = { is_doctor: boolean; treatments: ApiPhysioTreatment[]; therapists: ApiPhysioTherapistTime[] }

export type ApiPhysioPlanQuote = {
  conditions: string[]
  payer: ApiPhysioPlanPayer | null
  needs_approval: boolean
  /** Null when Billing is off. The sums are null while a treatment has no price; `covers_sar` also without an agreement that covers the patient. */
  money: { total_sar: number | null; covers_sar: number | null; pays_sar: number | null } | null
}

export type ApiPhysioPlanInput = {
  request_key: string
  patient_id: number
  area: ApiPhysioPlanArea
  service_ids: number[]
  per_week: 2 | 3
  diagnosis_icd10: string
  is_sport: boolean
  goals: string | null
  surgery: string | null
  surgery_date: string | null
  note: string | null
  therapist_id: number
  date: string
  start: string
}

export type ApiPhysioPlanCreated = {
  no: string
  care_type: string
  sessions_planned: number
  per_week: number
  status: string
  therapist: { id: number; name_en: string; name_ar: string }
  sessions: { no: string; n: number; start_at: string }[]
}

export const searchPhysioPlanPatients = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioPlanPatient[] }>("/api/physiotherapy/plan-patients", { query: { q: q.trim() || undefined }, signal })

export const getPhysioPlanOptions = (signal?: AbortSignal) => api.get<{ data: ApiPhysioPlanOptions }>("/api/physiotherapy/plan-options", { signal })

export const searchPhysioDiagnoses = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDiagnosis[] }>("/api/physiotherapy/icd10", { query: { q: q.trim() || undefined }, signal })

export const quotePhysioPlan = (body: { patient_id: number; service_ids: number[]; per_week: 2 | 3 }, signal?: AbortSignal) =>
  api.post<{ data: ApiPhysioPlanQuote }>("/api/physiotherapy/plans/quote", body, { signal })

export const createPhysioPlan = (body: ApiPhysioPlanInput) => api.post<{ data: ApiPhysioPlanCreated }>("/api/physiotherapy/plans", body)
