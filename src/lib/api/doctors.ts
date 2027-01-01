import { api } from "./client.ts"

/** Doctors > Doctors (DOC-01): shapes and calls of /api/doctors (docs/api/doctors.md in the API repo). */
export type ApiCredentialType = "scfhs" | "moh" | "bls" | "pals" | "acls" | "malpractice"

/** The most urgent credential of a doctor that is expired or due within 45 days; `days` is negative once expired. */
export type ApiCredentialAlert = { type: ApiCredentialType; expires: string; days: number; expired: boolean; required: boolean }

/** The staff list holds doctors, nurses and therapists (DOC-12). Nurses and therapists are listed only: no booking, hours or credentials. */
export type ApiStaffRole = "doctor" | "nurse" | "therapist"

/** `status`, `today`, `next_free`, `rating` and `month_visits` are null until check-in, appointments, hours, leave and reviews exist. */
export type ApiDoctorRow = {
  id: number
  name_en: string
  name_ar: string
  initials: string
  title_en: string | null
  title_ar: string | null
  staff_role: ApiStaffRole
  /** Null for a nurse or a therapist. */
  grade: "consultant" | "specialist" | "resident" | null
  clinic: { id: number; name_en: string; name_ar: string } | null
  room: string | null
  credential_alert: ApiCredentialAlert | null
  booking_blocked: boolean
  status: null
  today: null
  next_free: null
  rating: null
  month_visits: null
  /** True on the signed-in user's own doctor row. */
  mine: boolean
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

/** `staffRole` left out is every role; a list that is for doctors only asks for them. */
export type DoctorQuery = { search: string; clinicId: number | null; staffRole?: ApiStaffRole }

const query = (q: DoctorQuery) => ({ search: q.search.trim() || undefined, clinic_id: q.clinicId ?? undefined, staff_role: q.staffRole })

export const listDoctors = (q: DoctorQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<DoctorList>("/api/doctors", { query: { ...query(q), page, per_page: perPage }, signal })
export const getDoctorsSummary = (signal?: AbortSignal) => api.get<{ data: DoctorsSummary }>("/api/doctors/summary", { signal })
export const exportDoctors = (q: DoctorQuery, locale: "en" | "ar") => api.blob("/api/doctors/export", { query: { ...query(q), locale } })

/* ---- Add doctor (DOC-02): GET /api/lookups/doctor-form and POST /api/doctors ---- */

/** The lists of the form in one answer. `rooms` is null while no Rooms source exists; the Room list is then switched off. */
export type ApiDoctorFormLists = {
  specialties: { id: number; name_en: string; name_ar: string }[]
  nationalities: { key: string; name_en: string; name_ar: string }[]
  languages: { key: string; name_en: string; name_ar: string }[]
  clinics: { id: number; name_en: string; name_ar: string; rooms: string[] | null }[]
}

export type ApiDoctorRole = "doctor" | "head" | "director"

/** The body of POST /api/doctors. Empty optional fields are left out; the branch is the session's, never sent. */
export type NewDoctorInput = {
  name_en: string
  name_ar: string
  gender: "male" | "female"
  /** ISO day (Gregorian); the server computes the Hijri date. */
  birth_date: string
  nationality?: string
  languages: string[]
  specialty_id: number
  grade: "consultant" | "specialist" | "resident"
  scfhs: string
  years_experience?: number
  main_clinic_id: number
  room?: string
  accepts_online: boolean
  accepts_new: boolean
  mobile?: string
  work_email: string
  system_role: ApiDoctorRole
  ext?: string
  e_prescribing: boolean
}

/** The saved doctor: the id the page goes to and the five steps of "Before they can be booked". */
export type ApiDoctorCreated = {
  id: number
  user_id: number
  name_en: string
  name_ar: string
  initials: string
  title_en: string | null
  title_ar: string | null
  grade: "consultant" | "specialist" | "resident"
  female: boolean
  nationality: string | null
  languages: string[]
  specialty: { id: number; name_en: string; name_ar: string } | null
  years_experience: number | null
  clinic: { id: number; name_en: string; name_ar: string } | null
  room: string | null
  accepts_online: boolean
  accepts_new: boolean
  mobile: string | null
  work_email: string | null
  ext: string | null
  e_prescribing: boolean
  /** `licence` is null while SCFHS is not connected (D562). */
  checklist: { personal: boolean; licence: boolean | null; clinic: boolean; hours: boolean; account: boolean }
}

export const getDoctorFormLists = (signal?: AbortSignal) => api.get<{ data: ApiDoctorFormLists }>("/api/lookups/doctor-form", { signal })
export const createDoctor = (body: NewDoctorInput) => api.post<{ data: ApiDoctorCreated }>("/api/doctors", body)

/* ---- Doctor Settings (DOC-11): GET and PATCH /api/doctors/{id}, the deactivation preview and POST /api/doctors/{id}/deactivate ---- */

/** The form's doctor, nurse or therapist. `account` (the mobile, email and roles of the user account, D18) and the date of birth are sent to people who may edit doctors only. */
export type ApiDoctorProfile = {
  id: number
  staff_role: ApiStaffRole
  name_en: string
  name_ar: string
  title_en: string | null
  title_ar: string | null
  /** Null for a nurse or a therapist until it is chosen. */
  female: boolean | null
  birth_date: string | null
  birth_hijri: string | null
  nationality: string | null
  languages: string[]
  specialty: { id: number; name_en: string; name_ar: string } | null
  grade: "consultant" | "specialist" | "resident" | null
  scfhs: string | null
  years_experience: number | null
  clinic: { id: number; name_en: string; name_ar: string } | null
  room: string | null
  accepts_online: boolean
  accepts_new: boolean
  ext: string | null
  e_prescribing: boolean
  account: { mobile: string | null; email: string | null; roles: { key: string; name_en: string; name_ar: string }[] } | null
  deactivation: { deactivated_at: string; last_working_day: string | null; reason: string | null; left: boolean } | null
}

/** The body of PATCH /api/doctors/{id}: only what the form saves. A nurse or a therapist may have no gender, specialty, grade or clinic. The SCFHS number, mobile, email and role are never sent. */
export type DoctorProfileInput = {
  name_en: string
  name_ar: string
  gender?: "male" | "female"
  birth_date: string
  nationality?: string | null
  languages: string[]
  specialty_id: number | null
  grade: "consultant" | "specialist" | "resident" | null
  years_experience?: number | null
  main_clinic_id: number | null
  room?: string | null
  accepts_online: boolean
  accepts_new: boolean
  ext?: string | null
  e_prescribing: boolean
}

export type ApiDeactivationReason = "contract" | "resigned" | "transfer" | "retired" | "other"

/** What the Deactivate dialog shows for a last working day. Open referrals and unsigned notes are null: they come from Records, which is not built. */
export type ApiDeactivationPreview = {
  last_working_day: string
  future_bookings: number
  open_referrals: number | null
  unsigned_notes: number | null
  affected: import("./doctor-schedule.ts").ApiAffected | null
  candidates: import("./doctor-schedule.ts").ApiCandidate[] | null
}

export type DeactivateInput = {
  last_working_day: string
  reason: ApiDeactivationReason
  plan?: import("./doctor-schedule.ts").AffectedPlan
}

export type ApiDeactivated = import("./doctor-schedule.ts").ApiWriteResult & { doctor: ApiDoctorProfile }

export const getDoctorProfile = (id: string | number, signal?: AbortSignal) => api.get<{ data: ApiDoctorProfile }>(`/api/doctors/${id}`, { signal })
export const getDoctorFormListsWithRooms = (signal?: AbortSignal) => api.get<{ data: ApiDoctorFormLists }>("/api/lookups/doctor-form", { query: { rooms: 1 }, signal })
export const saveDoctorProfile = (id: string | number, body: DoctorProfileInput) => api.patch<{ data: ApiDoctorProfile }>(`/api/doctors/${id}`, body)
export const previewDeactivation = (id: string | number, from: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDeactivationPreview }>(`/api/doctors/${id}/deactivation-preview`, { query: { from }, signal })
export const deactivateDoctor = (id: string | number, body: DeactivateInput) => api.post<{ data: ApiDeactivated }>(`/api/doctors/${id}/deactivate`, body)
