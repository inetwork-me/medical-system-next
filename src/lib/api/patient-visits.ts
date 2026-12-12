import { api } from "./client.ts"
import type { ApiVisitStatus } from "./records-visits.ts"

/** Patients > Patient file > Visits (PAT-05): shape and call of /api/patients/{id}/visits (docs/api/patient-visits.md in the API repo). */

type Named = { name_en: string; name_ar: string }

export type ApiPatientVisitStatus = "all" | "upcoming" | "completed" | "cancelled"
export const PATIENT_VISIT_STATUSES: ApiPatientVisitStatus[] = ["all", "upcoming", "completed", "cancelled"]

/**
 * One row: a visit (`kind` visit) or an appointment that has no visit yet (`kind` appointment). `day` and `time` are the Riyadh
 * clock; `starts_at` and `ended_at` are UTC instants. `diagnosis` and `amount` are always null until Notes and Billing exist.
 */
export type ApiPatientVisitRow = {
  key: string
  kind: "visit" | "appointment"
  id: number
  number: string | null
  starts_at: string
  day: string
  time: string
  ended_at: string | null
  status: Exclude<ApiPatientVisitStatus, "all">
  visit_status: ApiVisitStatus | null
  type: string | null
  reason: { en: string; ar: string } | null
  clinic: ({ id: number } & Named) | null
  doctor: ({ id: number; title_en: string | null; title_ar: string | null } & Named) | null
  diagnosis: null
  amount: null
}

export type ApiPatientVisitCounts = Record<ApiPatientVisitStatus, number>

export type ApiPatientVisits = {
  data: ApiPatientVisitRow[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    counts: ApiPatientVisitCounts
    /** True when the user holds records.visit.view: only then do diagnosis, vitals, notes and prescription show. */
    can_view_record: boolean
    /** The clinic a doctor without all clinics is limited to, otherwise null. */
    clinic_locked: number | null
    /** First page only. */
    clinics?: ({ id: number } & Named)[]
  }
}

export type ApiPatientVisitsQuery = { status: ApiPatientVisitStatus; clinic: number | null }

export const listPatientVisits = (patient: string, view: ApiPatientVisitsQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiPatientVisits>(`/api/patients/${encodeURIComponent(patient)}/visits`, {
    query: { status: view.status === "all" ? undefined : view.status, clinic: view.clinic ?? undefined, page, per_page: perPage },
    signal,
  })
