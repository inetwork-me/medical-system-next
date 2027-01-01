import { api } from "./client.ts"

/** Doctors > Doctor page > Overview (DOC-06): shapes and calls of /api/doctors/{id}/overview and /assignments (docs/api/doctor-overview.md in the API repo). */
export type ApiOverviewWeekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"
export type ApiOverviewName = { id: number; name_en: string; name_ar: string }
export type ApiOverviewStatus = { kind: "in" | "later" | "off" | "leave"; starts: string | null; back_on: string | null; room: string | null }
export type ApiOverviewVisitState = "done" | "inRoom" | "waiting" | "checkedIn" | "booked"
export type ApiOverviewVisit = {
  id: number
  time: string
  /** Null for a person who may not read patients. */
  patient: ApiOverviewName | null
  reason: { en: string; ar: string } | null
  state: ApiOverviewVisitState
  waited: number | null
}
export type ApiOverviewCredential = { type: "scfhs" | "moh" | "bls" | "pals" | "acls" | "malpractice"; expires: string; required: boolean; days: number }
export type ApiOverviewShift = { from: string; to: string; room: string | null; telehealth: boolean }
export type ApiAssignRole = "visiting" | "member" | "cover"
export type ApiAssignment = { id: number; clinic: ApiOverviewName; role: ApiAssignRole; room: string | null; day: ApiOverviewWeekday; from: string; to: string; starts_on: string }

export type ApiDoctorOverview = {
  doctor: {
    id: number
    staff_role: "doctor"
    name_en: string
    name_ar: string
    initials: string
    female: boolean
    title_en: string | null
    title_ar: string | null
    grade: string
    years_experience: number | null
    languages: string[]
    accepts_new: boolean
    room: string | null
    ext: string | null
    active: boolean
    scfhs: string | null
    clinic: ApiOverviewName | null
    head_of_clinic_id: number | null
  }
  status: ApiOverviewStatus
  /** `licence` is null while SCFHS is not connected (D562). */
  checklist: { personal: boolean; licence: boolean | null; clinic: boolean; hours: boolean; account: boolean }
  book: { blocked_by_credential: boolean; setup_done: boolean }
  today: { seen: number; booked: number; next_free: string | null; rows: ApiOverviewVisit[] }
  week: { from: string; to: string; today: string; days: { day: ApiOverviewWeekday; date: string; booked: number }[] }
  month: {
    from: string
    to: string
    previous_month: string
    visits: number
    visits_change_pct: number | null
    consult_minutes: number | null
    clinic_consult_minutes: number | null
    no_show_pct: number | null
    clinic_no_show_pct: number | null
    rating: number | null
    reviews: number | null
  }
  works_in: {
    hours_total: number
    clinic_days: ApiOverviewWeekday[]
    telehealth: { days: ApiOverviewWeekday[]; from: string; to: string } | null
    shifts: Partial<Record<ApiOverviewWeekday, ApiOverviewShift[]>>
    assignments: ApiAssignment[]
  }
  credentials: { due: number; rows: ApiOverviewCredential[] }
  can: { edit: boolean; assign: boolean; view_patients: boolean }
  assignable_clinics: { id: number; name_en: string; name_ar: string; rooms: string[] }[]
}

/** A nurse or a therapist (DOC-12): who they are and where they work. Bookings, hours and credentials have no source for them yet. */
export type ApiMemberOverview = {
  doctor: Omit<ApiDoctorOverview["doctor"], "staff_role" | "female" | "grade"> & { staff_role: "nurse" | "therapist"; female: boolean | null; grade: string | null }
  can: ApiDoctorOverview["can"]
}

export type AssignInput = { clinic_id: number; role: ApiAssignRole; room: string | null; day: ApiOverviewWeekday; from: string; to: string }

export const getDoctorOverview = (id: number, signal?: AbortSignal) => api.get<{ data: ApiDoctorOverview | ApiMemberOverview }>(`/api/doctors/${id}/overview`, { signal })
export const assignDoctor = (id: number, input: AssignInput) => api.post<{ data: ApiAssignment }>(`/api/doctors/${id}/assignments`, input)
