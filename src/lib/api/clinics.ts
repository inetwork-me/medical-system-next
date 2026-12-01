import { api } from "./client.ts"

/** Clinics > Clinics (CLN-01): shapes and calls of /api/clinics (docs/api/clinics.md in the API repo). */
export type ApiClinicStatus = "open" | "busy" | "paused"

/** `head`, `doctors`, `rooms` and `today` are null until Doctors, Rooms and the visit counters exist. */
export type ApiClinicRow = {
  id: number
  name_en: string
  name_ar: string
  icon: string
  tone: string
  floor: number | null
  wing: string | null
  branch: { name_en: string; name_ar: string }
  specialty: { name_en: string; name_ar: string } | null
  status: ApiClinicStatus
  paused_from: string | null
  paused_until: string | null
  pause_note: string | null
  closes_at: string | null
  is_new: boolean
  head: { initials: string; name_en: string; name_ar: string } | null
  doctors: number | null
  rooms: number | null
  today: { seen: number; booked: number; waiting: number; avg_wait: number } | null
}

export type ApiClinicCounts = { all: number; open: number; busy: number; paused: number }

export type ClinicList = {
  data: ApiClinicRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiClinicCounts }
}

/** The four KPI figures; null where the figure has no source yet. */
export type ClinicsSummary = {
  clinics: number
  open: number
  doctors_on_duty: number | null
  doctors: number | null
  patients_today: number | null
  patients_change_pct: number | null
  avg_wait_min: number | null
}

export type ClinicQuery = { search: string; status: ApiClinicStatus | null; /** Rows per page (the API default is 50, at most 100). */ perPage?: number }

const query = (q: ClinicQuery) => ({ q: q.search.trim() || undefined, status: q.status ?? undefined, per_page: q.perPage })

export const listClinics = (q: ClinicQuery, signal?: AbortSignal) => api.get<ClinicList>("/api/clinics", { query: query(q), signal })
export const getClinicsSummary = (signal?: AbortSignal) => api.get<{ data: ClinicsSummary }>("/api/clinics/summary", { signal })
export const exportClinics = (q: ClinicQuery, locale: "en" | "ar") => api.blob("/api/clinics/export", { query: { ...query(q), locale } })
