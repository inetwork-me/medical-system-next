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

/** Refused with a 422 that carries no field errors (`export_too_large`) over 5,000 rows. With `ids` only the ticked patients are in it. */
export const exportPatients = (q: PatientListQuery, body: { format: "excel" | "pdf" | "csv"; columns: ExportColumn[]; periodFrom?: string; periodTo?: string; ids?: number[] }) =>
  api.post<{ data: ApiPatientExportRow[]; meta: { count: number } }>("/api/patients/export", {
    ...filters(q),
    format: body.format,
    columns: body.columns,
    ids: body.ids,
    period_from: body.periodFrom,
    period_to: body.periodTo,
  })

export const setPatientVip = (id: number, vip: boolean) => api.patch<{ data: ApiPatientRow }>(`/api/patients/${id}/tags`, { vip })

export type BanReason = "no_shows" | "unpaid" | "abusive" | "other"
export const banPatient = (id: number, body: { reason: BanReason; note?: string }) => api.post<{ data: ApiPatientRow }>(`/api/patients/${id}/ban`, body)

/** `can_archive` is false when the person may not cancel one of the upcoming visits. */
export type ApiArchiveCheck = { patient_id: number; upcoming_visits: number; balance: number; can_archive: boolean }
export const getArchiveCheck = (id: number, signal?: AbortSignal) => api.get<{ data: ApiArchiveCheck }>(`/api/patients/${id}/archive-check`, { signal })

/** Archives the file and cancels its upcoming visits (D269). A 422 with `has_visits` when the person may not cancel one of them. */
export const archivePatient = (id: number) => api.post<{ data: { id: number; archived: boolean; visits_cancelled: number } }>(`/api/patients/${id}/archive`, { acknowledge: true })

/* ---------------------------------------------------------------- bulk actions (PAT-16) */

/** The most patients one selection holds; the API refuses more (D109). */
export const BULK_MAX = 500

/** "Select all": the ids that match the filters. A 422 with `too_many_selected` when more than BULK_MAX match. */
export const listPatientIds = (q: PatientListQuery) => api.get<{ data: { ids: number[] } }>("/api/patients/ids", { query: filters(q) })

export type PatientBulkBody = { ids: number[] } & ({ action: "vip" } | { action: "ban"; reason: BanReason } | { action: "archive"; acknowledge: true })

/** One bulk action: `running` until the server is done with it, then the counts. After an Undo the state is `undone`. */
export type ApiPatientBulkRun = {
  id: number
  action: "vip" | "ban" | "archive"
  state: "running" | "done" | "undone"
  total: number
  done: number
  /** VIP already, or banned already. */
  unchanged: number
  failed: number
  /** Not archived: upcoming visits the person may not cancel. */
  has_visits: number
  visits_cancelled: number
  undone: number
  /** Changed by someone since, so left as they are by the Undo. */
  left: number
  visits_not_restored: number
  /** Sent when exactly one patient was VIP already. */
  unchanged_patient: (Named & { gender: string | null }) | null
}

export const startPatientBulk = (body: PatientBulkBody) => api.post<{ data: ApiPatientBulkRun }>("/api/patients/bulk", body)
export const getPatientBulkRun = (id: number) => api.get<{ data: ApiPatientBulkRun }>(`/api/patients/bulk/${id}`)
export const undoPatientBulk = (id: number) => api.post<{ data: ApiPatientBulkRun }>(`/api/patients/bulk/${id}/undo`)

export type ApiBulkArchiveCheck = {
  patients: ({ id: number; upcoming_visits: number } & Named)[]
  /** The visits that will be cancelled; those of patients who cannot be archived are not counted. */
  upcoming_visits: number
  has_visits: number
  balance: number
}
export const getBulkArchiveCheck = (ids: number[], signal?: AbortSignal) => api.post<{ data: ApiBulkArchiveCheck }>("/api/patients/bulk/archive-check", { ids }, { signal })
