import { api } from "./client.ts"
import type { ApiAssignment } from "./doctor-overview.ts"

/** Doctors > Schedule (DOC-07): shapes and calls of /api/doctors/{id}/schedule (docs/api/doctor-schedule.md in the API repo). */

export type ApiWeekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"

export type ApiShift = { from: string; to: string; room: string | null; telehealth: boolean }

export type ApiWeek = Record<ApiWeekday, ApiShift[]>

export type ApiBi = { name_en: string; name_ar: string }

/** One booking a change leaves at risk. Shared by hours, day switch, booking settings and (later) leave and time off. */
export type ApiAffectedBooking = {
  id: number
  version: number
  date: string
  start: string
  end: string
  telehealth: boolean
  status: "booked" | "confirmed"
  /** outside_hours, day_off, telehealth_off, over_daily_max (more codes come with leave and time off). */
  reason: string
  /** Null when the user may not see patient names. */
  patient: ApiBi | null
  service: ApiBi | null
}

export type ApiAffected = { total: number; shown: number; truncated: boolean; items: ApiAffectedBooking[] }

/** The decision for one booking. `date` and `time` only for a move. */
export type AffectedChoice = { appointment_id: number; version: number; action: "keep" | "move"; date?: string; time?: string }

/** A colleague who could take the bookings: how many of them at the same date and time (`all`, `some`), or on leave until a date, or no free time at all. */
export type ApiCandidate = {
  doctor: { id: number; name_en: string; name_ar: string; title_en: string | null; title_ar: string | null }
  state: "all" | "some" | "leave" | "unavailable"
  covered: number
  total: number
  /** The last affected day the colleague is on leave (state `leave`). */
  until: string | null
}

/** The plan for a long list (more than 5): one choice for every booking without its own. */
export type AffectedPlan = { mode: "doctor"; doctor_id: number } | { mode: "spread" } | { mode: "cancel" }

export type AffectedDecisions = { choices?: AffectedChoice[]; keep_rest?: boolean; plan?: AffectedPlan }

/** Bookings above this number are decided with the plan block instead of one by one (the same number as the mock screen). */
export const AFFECTED_MANY = 5

/** A plan too long for the request runs in the queue: the page polls this run. */
export type ApiPlanRunRef = { id: number; status: "queued" | "running" | "done" | "failed"; total: number }

export type ApiPlanRun = {
  id: number
  status: ApiPlanRunRef["status"]
  mode: "doctor" | "spread" | "cancel"
  total: number
  placed: number
  cancelled: number
  /** The bookings that could not be placed and stay booked (reason `could_not_place`), once done. */
  unplaced: ApiAffected | null
  error: string | null
  finished_at: string | null
}

export type ApiScheduleBooking = {
  visit_min: number | null
  max_per_day: number | null
  online: boolean
  accepts_new: boolean
  telehealth: boolean
  clinic_visit_min: number
}

export type ApiDoctorSchedule = {
  doctor: { id: number; name_en: string; name_ar: string; female: boolean; staff_role: "doctor" | "therapist" | "nurse"; room: string | null; clinic: (ApiBi & { id: number }) | null }
  week: ApiWeek
  /** The nearest saved week that starts after today. */
  coming: { applies_from: string; week: ApiWeek } | null
  /** True while no hours version exists: the week is the clinic's hours cut to the doctor's days. */
  derived: boolean
  hours_total: number
  booked: Partial<Record<ApiWeekday, number>>
  booked_dates: Partial<Record<ApiWeekday, string>>
  versions: { id: number; applies_from: string; applies_until: string | null; hours: number }[]
  rooms: string[]
  /** Shifts in other clinics (Assign clinic), for the dashed chips. */
  other_clinics: ApiAssignment[]
  booking: ApiScheduleBooking
  leave: null
}

export type ApiHoursError = { weekday: number; index: number; kind: "order" | "overlap" | "room_unknown" | "room"; room?: string; doctor?: ApiBi & { id: number } }

export type ApiHoursPreview = {
  /** Only when asked for and the list is long. */
  candidates?: ApiCandidate[]
  valid: boolean
  errors: ApiHoursError[]
  applies_error: string | null
  hours: { total: number; days: number; was: number }
  affected: ApiAffected
}

/** Why a booking setting was refused (D91): the screen words it from `reason` and `params`. */
export type ApiSettingsRefusal = { field: string; reason: string; params: Record<string, number> }

export type ApiMoveSlots = { date: string; reason: string | null; slots: { start: string; end: string }[] }

export type ApiBookingSettingsPatch = Partial<{ visit_min: number | null; max_per_day: number; online: boolean; accepts_new: boolean; telehealth: boolean }>

export type HoursInput = { applies_from: string; week: Partial<Record<ApiWeekday, { from: string; to: string; room: string | null; telehealth: boolean }[]>> }

/** What a write answers besides its own fields: how many bookings were moved and kept. The page reloads the schedule after a write. */
export type ApiWriteResult = {
  moved?: number
  kept?: number
  cancelled?: number
  /** What a plan could not place: they stay booked. */
  unplaced?: ApiAffected | null
  /** A long plan runs in the queue: poll `getPlanRun`. */
  plan_run?: ApiPlanRunRef | null
}

const base = (id: string | number) => `/api/doctors/${id}`

export const getDoctorSchedule = (id: string | number, signal?: AbortSignal) => api.get<{ data: ApiDoctorSchedule }>(`${base(id)}/schedule`, { signal })

export const toggleDoctorDay = (id: string | number, weekday: ApiWeekday, on: boolean, d: AffectedDecisions = {}) =>
  api.put<{ data: ApiWriteResult }>(`${base(id)}/day-toggle`, { weekday, on, ...d })

export const previewDoctorHours = (id: string | number, input: HoursInput, signal?: AbortSignal, withCandidates = false) =>
  api.post<{ data: ApiHoursPreview }>(`${base(id)}/hours/preview`, withCandidates ? { ...input, with_candidates: true } : input, { signal })

export const getPlanRun = (id: string | number, run: number, signal?: AbortSignal) => api.get<{ data: ApiPlanRun }>(`${base(id)}/affected-plans/${run}`, { signal })

export const saveDoctorHours = (id: string | number, input: HoursInput, d: AffectedDecisions = {}) =>
  api.post<{ data: ApiWriteResult }>(`${base(id)}/hours`, { ...input, ...d })

export const saveBookingSettings = (id: string | number, patch: ApiBookingSettingsPatch, d: AffectedDecisions = {}) =>
  api.patch<{ data: ApiWriteResult & { booking: ApiScheduleBooking; moved: number; kept: number } }>(`${base(id)}/booking-settings`, { ...patch, ...d })

export const getMoveSlots = (id: string | number, body: { date: string; appointment_id: number; applies_from?: string; week?: HoursInput["week"] }, signal?: AbortSignal) =>
  api.post<{ data: ApiMoveSlots }>(`${base(id)}/move-slots`, body, { signal })
