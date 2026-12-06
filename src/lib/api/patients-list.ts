import { api } from "./client.ts"

/** Patients > Patients (PAT-01): shapes and calls of the list, stats, count, sheet, export and row-menu routes (docs/api/patients-list.md in the API repo). */

export type ApiPatientTag = "vip" | "banned" | "incomplete" | "duplicate"
export type ApiPatientChip = "all" | ApiPatientTag
export type ApiPatientGender = "male" | "female"
export type ApiPatientRegion = "riyadh" | "jeddah" | "eastern" | "makkah" | "madinah" | "other"

type Named = { name_en: string; name_ar: string }

/** One row of the list. `last_visit_at` and `visits_count` are the counters kept on the file. */
export type ApiPatientRow = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  gender: ApiPatientGender
  age: number | null
  mobile: string | null
  region: ApiPatientRegion
  /** Sent for region `other` only. */
  city: Named | null
  branch_id: number
  tags: ApiPatientTag[]
  last_visit_at: string | null
  visits_count: number
  registered_at: string | null
  duplicate_of: ({ id: number; mrn: string } & Named) | null
  duplicate_restricted: boolean
}

export type ApiPatientCounts = Record<ApiPatientChip, number>

export type ApiPatientList = {
  data: ApiPatientRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiPatientCounts }
}

/** The side sheet: the row plus the facts. `visits` and `payments` are null until those modules exist. */
export type ApiPatientSummary = ApiPatientRow & {
  whatsapp: string | null
  /** Masked by the server: the first digit and the last two. */
  national_id: string | null
  birth_date: string | null
  birth_estimated: boolean
  nationality: Named | null
  region_city: Named | null
  district: string | null
  insurance: { insurer_en: string; insurer_ar: string; class_en: string | null; class_ar: string | null } | null
  classification: "regular" | "vip" | null
  registered_by: string | null
  blood_type: string | null
  visits: null
  payments: null
  activity: { kind: string; at: string | null; by: string | null }[]
  files: { name: string | null; size: number | null; mime: string | null; kind: string }[]
}

/** Null where the figure has no history to compare yet (the card hides the change). */
export type ApiPatientStats = {
  total: number
  new_this_month: number
  vip: number
  incomplete: number
  deltas: { total_pct: number | null; new_pct: number | null; vip_added: number | null; incomplete_change: number | null }
  gender: { male: number; female: number; unset: number }
  age_groups: { key: "children" | "youth" | "adults" | "seniors"; count: number }[]
  regions: { key: ApiPatientRegion; count: number }[]
}

export type ApiPatientBranch = { id: number; name_en: string; name_ar: string }

/** The list's filters as the screen holds them (the URL). */
export type PatientListQuery = {
  q?: string
  chip?: ApiPatientChip
  gender?: ApiPatientGender
  ageFrom?: number
  ageTo?: number
  region?: ApiPatientRegion
  branch?: number
  from?: string
  to?: string
  tags?: ApiPatientTag[]
}

const filters = (q: PatientListQuery) => ({
  q: q.q?.trim() || undefined,
  chip: q.chip && q.chip !== "all" ? q.chip : undefined,
  gender: q.gender,
  age_from: q.ageFrom,
  age_to: q.ageTo,
  region: q.region,
  branch: q.branch,
  seen_from: q.from,
  seen_to: q.to,
  tags: q.tags && q.tags.length ? q.tags.join(",") : undefined,
})

export const listPatients = (q: PatientListQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiPatientList>("/api/patients", { query: { ...filters(q), page, per_page: perPage }, signal })

export const countPatients = (q: PatientListQuery, signal?: AbortSignal) => api.get<{ data: { count: number } }>("/api/patients/count", { query: filters(q), signal })

export const getPatientStats = (signal?: AbortSignal, fresh = false) =>
  api.get<{ data: ApiPatientStats }>(fresh ? "/api/patients/stats?fresh=1" : "/api/patients/stats", { signal })

export const listPatientBranches = (signal?: AbortSignal) => api.get<{ data: ApiPatientBranch[] }>("/api/patients/branches", { signal })

export const getPatientSummary = (id: number, signal?: AbortSignal) => api.get<{ data: ApiPatientSummary }>(`/api/patients/${id}/summary`, { signal })

export type ExportColumn = "name" | "contact" | "lastVisit" | "tags"

/** One row of the export; it holds only the ticked columns. */
export type ApiPatientExportRow = {
  mrn?: string
  name_en?: string
  name_ar?: string
  mobile?: string | null
  region?: ApiPatientRegion
  city?: Named | null
  last_visit_at?: string | null
  tags?: ApiPatientTag[]
}

/** Refused with a 422 that carries no field errors (`export_too_large`) over 5,000 rows. */
export const exportPatients = (q: PatientListQuery, body: { format: "excel" | "pdf" | "csv"; columns: ExportColumn[]; periodFrom?: string; periodTo?: string }) =>
  api.post<{ data: ApiPatientExportRow[]; meta: { count: number } }>("/api/patients/export", {
    ...filters(q),
    format: body.format,
    columns: body.columns,
    period_from: body.periodFrom,
    period_to: body.periodTo,
  })

export const setPatientVip = (id: number, vip: boolean) => api.patch<{ data: ApiPatientRow }>(`/api/patients/${id}/tags`, { vip })

export type BanReason = "no_shows" | "unpaid" | "abusive" | "other"
export const banPatient = (id: number, body: { reason: BanReason; note?: string }) => api.post<{ data: ApiPatientRow }>(`/api/patients/${id}/ban`, body)

/** Both figures are null until the visits and billing modules exist. */
export const getArchiveCheck = (id: number, signal?: AbortSignal) =>
  api.get<{ data: { patient_id: number; upcoming_visits: number | null; balance: number | null } }>(`/api/patients/${id}/archive-check`, { signal })

export const archivePatient = (id: number) => api.post<{ data: { id: number; archived: boolean } }>(`/api/patients/${id}/archive`, { acknowledge: true })
