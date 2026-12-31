import { api } from "./client.ts"
import type { ApiRxFrequency } from "./records-prescription.ts"

/** Patients > Patient file > Medical (PAT-07): shapes and calls of /api/patients/{id}/medical, /prescriptions and /api/lookups/drugs (docs/api/patient-medical.md in the API repo). */

type Named = { name_en: string; name_ar: string }

/** Severity and detail have no source on the file yet, so they are always null. */
export type ApiMedicalAllergy = { id: number; name: string; severity: null; detail: null }

export type ApiDiagnosisStatus = "active" | "treated" | "resolved"
export type ApiMedicalDiagnosis = { id: number; icd10_code: string; since: string; status: ApiDiagnosisStatus } & Named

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

export type ApiPatientMedical = {
  data: {
    allergies: ApiMedicalAllergy[]
    no_known_allergies: boolean
    diagnoses: ApiMedicalDiagnosis[]
    medications: ApiMedication[]
    vitals: ApiMedicalVitals
    /** Lab results are not built yet: always null. */
    labs: null
  }
  meta: { can_prescribe: boolean; labs_available: boolean }
}

export type ApiMedicine = { id: number; brand_en: string | null; brand_ar: string | null; form: string | null; route: string | null; group: string | null } & Named

export type ApiPrescribeBody = { medicine_id: number; dose: string; frequency: ApiFrequency; days: number; refills: number; instructions: string | null }

export const getPatientMedical = (patient: string, signal?: AbortSignal) => api.get<ApiPatientMedical>(`/api/patients/${encodeURIComponent(patient)}/medical`, { signal })

export const prescribeMedicine = (patient: string, body: ApiPrescribeBody) => api.post<{ data: ApiMedication }>(`/api/patients/${encodeURIComponent(patient)}/prescriptions`, body)

export const searchMedicines = (q: string, signal?: AbortSignal) => api.get<{ data: ApiMedicine[] }>("/api/lookups/drugs", { query: { q: q.trim() || undefined }, signal })
