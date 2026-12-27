import { api } from "./client.ts"

/** Patients > Patient file (PAT-03): shapes and calls of /api/patients/{id} (docs/api/patient-file.md in the API repo). */

export type ApiPatientName = { key: string; name_en: string; name_ar: string }

/** The profile card, personal info, attention card and the ring numbers this module owns. The identity number is masked by the API. */
export type ApiPatientFile = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  gender: "male" | "female" | null
  age: number | null
  birth_date: string | null
  birth_estimated: boolean
  mobile: string | null
  whatsapp: string | null
  national_id: string | null
  nationality: ApiPatientName | null
  city: ApiPatientName | null
  region: string | null
  blood_type: string | null
  classification: ApiPatientName
  insurance: { insurer: string; name_en: string; name_ar: string; class: string | null } | null
  registered_at: string | null
  status: "active" | "banned"
  vip: boolean
  duplicate_of: { id: number; mrn: string } | null
  completeness: { complete: number; total: number; missing: ApiPatientMissing[] }
  /** The Eyes and Dental tabs of the session branch: on there and used by at least one clinic (D10). */
  specialty_tabs: { eyes: boolean; dental: boolean }
}

export type ApiPatientMissing = "gender" | "birthDate" | "phone" | "nationalId" | "nationality" | "address"

export type ApiPatientNoteType = "clinical" | "nursing" | "followup"

export type ApiPatientNote = {
  id: number
  type: ApiPatientNoteType
  text: string
  shared_with_patient: boolean
  visit_id: number | null
  author: { id: number; name: string } | null
  created_at: string
}

/** The Overview widgets: the two newest notes and the total; `notes` is null for a user without records access. */
export type ApiPatientOverview = { notes: { total: number; items: ApiPatientNote[] } | null }

export type NewPatientNoteInput = { type: ApiPatientNoteType; text: string; shared_with_patient: boolean }

export const getPatientFile = (id: string, signal?: AbortSignal) => api.get<{ data: ApiPatientFile }>(`/api/patients/${encodeURIComponent(id)}`, { signal })

export const getPatientOverview = (id: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPatientOverview }>(`/api/patients/${encodeURIComponent(id)}/overview`, { signal })

export const addPatientNote = (id: string, input: NewPatientNoteInput) => api.post<{ data: ApiPatientNote }>(`/api/patients/${encodeURIComponent(id)}/notes`, input)

/** Tell the API the profile was printed or saved as a PDF, so the audit log can say so. */
export const recordPatientProfileExport = (id: string, kind: "print" | "pdf") =>
  api.post<{ data: { kind: string } }>(`/api/patients/${encodeURIComponent(id)}/profile-exports`, { kind })

/** Patients > Patient file > Activity (PAT-11): the entries of the audit log that are about this file (docs/api/patient-activity.md in the API repo). */
export type ApiActivityKind = "added" | "edited" | "flagged"
export type ApiActivityEvent = "created" | "note_added" | "updated" | "vip_changed" | "banned" | "duplicate_warning_overridden"

export type ApiPatientActivity = {
  id: number
  event: ApiActivityEvent
  kind: ApiActivityKind
  /** The real user who made the change; null when no person made it. */
  actor: { id: number; name: string; initials: string } | null
  detail: { vip?: boolean; reason?: "no_shows" | "unpaid" | "abusive" | "other" | null; type?: ApiPatientNoteType | null }
  at: string
}

export type ApiPatientActivityPage = {
  data: ApiPatientActivity[]
  /** The whole file, whatever the filters are. */
  counts: Record<"all" | ApiActivityKind, number>
  staff: { id: number; name: string }[]
  meta: { page: number; per_page: number; total: number; has_more: boolean }
}

export type PatientActivityFilter = { staff?: number | null; kind?: "all" | ApiActivityKind }

export const getPatientActivity = (id: string, f: PatientActivityFilter, page: number, signal?: AbortSignal) =>
  api.get<ApiPatientActivityPage>(`/api/patients/${encodeURIComponent(id)}/activity`, {
    query: { staff: f.staff ?? undefined, kind: f.kind && f.kind !== "all" ? f.kind : undefined, page },
    signal,
  })

/** The entries of the current filter for the CSV; writes `patient.activity_exported`. Refused with a 422 over 5,000 entries. */
export const exportPatientActivity = (id: string, f: PatientActivityFilter) =>
  api.post<{ data: ApiPatientActivity[]; meta: { count: number } }>(`/api/patients/${encodeURIComponent(id)}/activity/export`, {
    staff: f.staff ?? undefined,
    kind: f.kind && f.kind !== "all" ? f.kind : undefined,
  })
