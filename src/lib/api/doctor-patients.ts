import { api } from "./client.ts"

/** Doctors > Doctor page > Patients (DOC-08): shapes and calls of /api/doctors/{id}/patients and its xlsx export (docs/api/doctor-patients.md in the API repo). */
export type ApiDoctorPatientsFilter = "all" | "due" | "new"
export const DOCTOR_PATIENT_FILTERS: ApiDoctorPatientsFilter[] = ["all", "due", "new"]

export type ApiDoctorPatientRow = {
  patient: { id: number; mrn: string; name_en: string; name_ar: string }
  /** Whole years; null when the file has no birth date. */
  age: number | null
  /** Riyadh calendar day (YYYY-MM-DD). */
  last_visit: string
  /** Riyadh calendar day of the next booked appointment with this doctor, null when none. */
  next_visit: string | null
  /** Always null until a follow-up date is recorded (the page keeps the badge off). */
  overdue: boolean | null
  /** Always null until visit notes record a diagnosis. */
  condition: string | null
  /** The payer key stored on the last visit (bupa, tawuniya, medgulf, rajhi, self), null when none. */
  payer: string | null
  is_new: boolean
}

export type ApiDoctorPatients = {
  data: ApiDoctorPatientRow[]
  meta: {
    doctor: { id: number; name_en: string; name_ar: string; female: boolean }
    page: number
    per_page: number
    total: number
    last_page: number
    /** `due` is null while no follow-up date is recorded. The whole object is null on a request with a search text (the numbers do not follow it). */
    counts: { all: number; due: number | null; new: number } | null
    follow_up_available: boolean
  }
}

export type ApiDoctorPatientsQuery = { filter: ApiDoctorPatientsFilter; search: string }

export const listDoctorPatients = (doctor: number, view: ApiDoctorPatientsQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiDoctorPatients>(`/api/doctors/${doctor}/patients`, { query: { filter: view.filter, search: view.search || undefined, page, per_page: perPage }, signal })

/** The xlsx of the rows in view, built on the server (more than 5,000 rows is a 422 `export_too_large`). */
export const exportDoctorPatients = (doctor: number, view: ApiDoctorPatientsQuery, locale: "en" | "ar") =>
  api.blob(`/api/doctors/${doctor}/patients/export`, { query: { filter: view.filter, search: view.search || undefined, locale } })
