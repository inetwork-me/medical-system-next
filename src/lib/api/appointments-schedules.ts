import type { AffectedDecisions, ApiAffected, ApiPlanRunRef } from "./doctor-schedule.ts"
import { api } from "./client.ts"
import type { ApiLeaveType } from "./doctor-leave.ts"

/** Appointments > Schedules (APT-04): shapes and calls of the page and the Add time off dialog (docs/api/appointments-schedules.md in the API repo). */

/** The Schedules labels a time off is added under (D95); the server saves each as a Doctors leave type. */
export type ApiTimeOffReason = "annual" | "sick" | "training" | "personal" | "other"

export type ApiScheduleCell = {
  date: string
  /** hours: works; off: approved time off covers a working day; none: not a working day. */
  state: "hours" | "off" | "none"
  shifts: { from: string; to: string }[]
}

export type ApiScheduleTimeOff = {
  id: number
  from: string
  to: string
  status: "pending" | "approved"
  type: ApiLeaveType
  /** The Schedules label that shows the leave type. */
  reason: ApiTimeOffReason
}

export type ApiScheduleDoctor = {
  id: number
  /** True for the signed-in user's own doctor row. */
  own: boolean
  name_en: string
  name_ar: string | null
  initials: string
  clinic: { name_en: string; name_ar: string | null } | null
  slot_minutes: number
  /** Seven days, Sunday to Saturday. */
  week: ApiScheduleCell[]
  load: { used: number; total: number }
  time_off: ApiScheduleTimeOff[]
}

export type ApiSchedulesPage = {
  data: ApiScheduleDoctor[]
  meta: { week_start: string; week_end: string; today: string; page: number; per_page: number; total: number; last_page: number; branch: { id: number | null; name_en: string | null; name_ar: string | null } }
}

export type ApiTimeOffPreview = {
  bookings: number
  overlap: { from: string; to: string; status: string } | null
  /** What the save makes of the entry: approved for someone who may approve, pending for a doctor's own request. */
  will_be: "approved" | "pending"
}

export type NewTimeOffInput = { doctor_id: number; reason: ApiTimeOffReason; from: string; to: string }

export type ApiTimeOffSaved = {
  id: number
  doctor_id: number
  from: string
  to: string
  status: "pending" | "approved"
  type: ApiLeaveType
  reason: ApiTimeOffReason
  bookings: number
  moved: number
  kept: number
  cancelled: number
  /** What a plan could not place: they stay booked. */
  unplaced: ApiAffected | null
  /** A long plan runs in the queue: poll the plan run of the doctor. */
  plan_run: ApiPlanRunRef | null
  /** How long Undo works, in seconds. */
  undo_seconds: number
}

export const getSchedules = (page = 1, signal?: AbortSignal) => api.get<ApiSchedulesPage>("/api/appointments/schedules", { query: { week_of: "today", page, per_page: SCHEDULES_PER_PAGE }, signal })

/** Doctors one page of the schedules holds (the API default); Show more reads the next page (D84). */
export const SCHEDULES_PER_PAGE = 30

export const previewTimeOff = (doctorId: number, from: string, to: string, signal?: AbortSignal) =>
  api.get<{ data: ApiTimeOffPreview }>("/api/appointments/time-off/preview", { query: { doctor_id: doctorId, from, to }, signal })

/** Saves the time off. Answers 422 `affected_bookings` (with the list) until each booked patient has a choice. */
export const createTimeOff = (input: NewTimeOffInput, d: AffectedDecisions = {}) => api.post<{ data: ApiTimeOffSaved }>("/api/appointments/time-off", { ...input, ...d })

/** Undo: takes back time off the person added a moment ago (Doctors leave API). */
export const withdrawLeave = (id: number) => api.delete<{ data: { id: number } }>(`/api/doctors/leaves/${id}`)
