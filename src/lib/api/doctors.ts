import { api } from "./client.ts"

/** Doctors > Doctors (DOC-01): shapes and calls of /api/doctors (docs/api/doctors.md in the API repo). */
export type ApiCredentialType = "scfhs" | "moh" | "bls" | "pals" | "acls" | "malpractice"

/** The most urgent credential of a doctor that is expired or due within 45 days; `days` is negative once expired. */
export type ApiCredentialAlert = { type: ApiCredentialType; expires: string; days: number; expired: boolean; required: boolean }

/** `status`, `today`, `next_free`, `rating` and `month_visits` are null until check-in, appointments, hours, leave and reviews exist. */
export type ApiDoctorRow = {
  id: number
  name_en: string
  name_ar: string
  initials: string
  title_en: string | null
  title_ar: string | null
  grade: "consultant" | "specialist" | "resident"
  clinic: { id: number; name_en: string; name_ar: string } | null
  room: string | null
  credential_alert: ApiCredentialAlert | null
  booking_blocked: boolean
  status: null
  today: null
  next_free: null
  rating: null
  month_visits: null
}

/** Only `all` has a number: In clinic, Later today and Away have no source yet. */
export type ApiDoctorCounts = { all: number; in: number | null; later: number | null; away: number | null }

export type DoctorList = {
  data: ApiDoctorRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiDoctorCounts }
}

/** The KPI cards and the tab counts; null where the figure has no source yet. */
export type DoctorsSummary = {
  doctors: number
  on_duty: number | null
  booked_today: number | null
  booked_change_pct: number | null
  away: number | null
  on_leave: number | null
  off_today: number | null
  credentials_due: number
  credentials_expired: number
  pending_leave: number | null
}

export type DoctorQuery = { search: string; clinicId: number | null }

const query = (q: DoctorQuery) => ({ search: q.search.trim() || undefined, clinic_id: q.clinicId ?? undefined })

export const listDoctors = (q: DoctorQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<DoctorList>("/api/doctors", { query: { ...query(q), page, per_page: perPage }, signal })
export const getDoctorsSummary = (signal?: AbortSignal) => api.get<{ data: DoctorsSummary }>("/api/doctors/summary", { signal })
export const exportDoctors = (q: DoctorQuery, locale: "en" | "ar") => api.blob("/api/doctors/export", { query: { ...query(q), locale } })
