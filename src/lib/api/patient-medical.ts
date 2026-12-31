import { api } from "./client.ts"
import type { ApiRxFrequency } from "./records-prescription.ts"

/** Patients > Patient file > Medical (PAT-07): shapes and calls of /api/patients/{id}/medical, /prescriptions and /api/lookups/drugs (docs/api/patient-medical.md in the API repo). */

type Named = { name_en: string; name_ar: string }

/** Severity and detail have no source on the file yet, so they are always null. */
export type ApiMedicalAllergy = { id: number; name: string; severity: null; detail: null }

export type ApiDiagnosisStatus = "active" | "treated" | "resolved"
/** From the file's problem list, or from a signed visit note whose code is not on that list. `id` is unique within its source. */
export type ApiMedicalDiagnosis = { id: number; source: "problem" | "note"; icd10_code: string; since: string; status: ApiDiagnosisStatus } & Named

export type ApiFrequency = "once" | "twice" | "three" | "as_needed" | "evening"
export const API_FREQUENCIES: ApiFrequency[] = ["once", "twice", "three", "as_needed", "evening"]
export const API_DURATIONS = [5, 7, 10, 14, 30, 90] as const

/** One prescribed medicine. `started_on` is the Riyadh day it was prescribed; `status` is stopped when the course has run out or was cancelled. */
export type ApiMedication = {
  id: number
  prescription_id: number
  medicine: { id: number; form: string | null } & Named
  dose: string
  /** One of ApiFrequency, or of ApiRxFrequency when the Prescription page of Medical records wrote it. */
  frequency: ApiFrequency | ApiRxFrequency
  days: number
  refills: number
  instructions: string | null
  started_on: string
  by: { name_en: string | null; name_ar: string | null }
  status: "active" | "stopped"
}

export type ApiMedicalVitals = {
  weight: number | null
  height: number | null
  bmi: number | null
  spo2: number | null
  /** The weights of the last 12 readings, oldest first; `date` is the Riyadh day. */
  history: { date: string; kg: number }[]
}

/** One released value with its limits when it was saved; `flag` is null for a normal value, C for a critical one. */
export type ApiMedicalLabResult = {
  id: number
  value: number | null
  decimals: number
  unit: string | null
  ref_low: number | null
  ref_high: number | null
  flag: "H" | "L" | "C" | null
} & Named

/** The latest order with released results; only its released tests. `date` is the Riyadh day the sample was collected. */
export type ApiMedicalLabs = { order_no: string; date: string; tests: Named[]; results: ApiMedicalLabResult[] }

export type ApiPatientMedical = {
  data: {
    allergies: ApiMedicalAllergy[]
    no_known_allergies: boolean
    diagnoses: ApiMedicalDiagnosis[]
    medications: ApiMedication[]
    vitals: ApiMedicalVitals
    /** Null when nothing is released yet, or when `meta.labs_available` is false. */
    labs: ApiMedicalLabs | null
  }
  /** `labs_available` is false when the user may not open lab orders. */
  meta: { can_prescribe: boolean; labs_available: boolean }
}

export type ApiMedicine = { id: number; brand_en: string | null; brand_ar: string | null; form: string | null; route: string | null; group: string | null } & Named

export type ApiPrescribeBody = { medicine_id: number; dose: string; frequency: ApiFrequency; days: number; refills: number; instructions: string | null }

export const getPatientMedical = (patient: string, signal?: AbortSignal) => api.get<ApiPatientMedical>(`/api/patients/${encodeURIComponent(patient)}/medical`, { signal })

export const prescribeMedicine = (patient: string, body: ApiPrescribeBody) => api.post<{ data: ApiMedication }>(`/api/patients/${encodeURIComponent(patient)}/prescriptions`, body)

export const searchMedicines = (q: string, signal?: AbortSignal) => api.get<{ data: ApiMedicine[] }>("/api/lookups/drugs", { query: { q: q.trim() || undefined }, signal })
