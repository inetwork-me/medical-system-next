import { api } from "./client.ts"
import type { ApiHomeOverdue, ApiHomeVisitDetail, ApiHomeVisitStatus } from "./home-visits.ts"

/** Appointments > Calendar (APT-01): shapes and calls of /api/appointments (docs/api/appointments-calendar.md in the API repo). */

export type ApiApptStatus =
  | "booked"
  | "confirmed"
  | "arrived"
  | "with_doctor"
  | "completed"
  | "no_show"
  | "cancelled"

/** One appointment on the board. `start` and `since` are minutes after midnight (Asia/Riyadh). */
export type ApiApptRow = {
  id: number
  doctor_id: number
  date: string
  start: number
  duration: number
  patient: { id: number; mrn: string; name_en: string; name_ar: string }
  reason: { en: string; ar: string } | null
  status: ApiApptStatus
  telehealth: boolean
  since: number | null
  arrived_at: string | null
  called_in_at: string | null
  room: string | null
  version: number
  place: "clinic" | "home"
  /** Of a home visit (HOM-06). */
  home: { district: string; status: ApiHomeVisitStatus; overdue: boolean } | null
}

export type ApiRows = {
  data: ApiApptRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; /** Home visits that should have ended half an hour ago (D440). */ home_overdue: ApiHomeOverdue[] }
}

/** `today` is the date in Riyadh; `calendar` and `list` are the same number (today's appointments that are not cancelled). */
export type ApiTabCounts = {
  data: { today: string; calendar: number; list: number; waiting: number }
}

export type ApiDayCount = { date: string; count: number; closed: boolean }

export type ApiBoardDoctor = {
  id: number
  name_en: string
  name_ar: string
  initials: string
  clinic_id: number | null
  clinic_en: string | null
  clinic_ar: string | null
  room: string | null
  shifts: { start: number; end: number }[]
  breaks: { start: number; minutes: number }[]
  appointments: number
}

export type ApiTimelineType =
  | "booked"
  | "reminder_sent"
  | "confirmed"
  | "arrived"
  | "called_in"
  | "finished"
  | "no_show"
  | "cancelled"
  | "rescheduled"

export type ApiApptDetail = ApiApptRow & {
  patient_facts: {
    age: number | null
    vip: boolean
    no_shows_this_year: number
    mobile: string | null
    guardian: { name: string | null; mobile: string | null } | null
  }
  doctor: { id: number; name_en: string; name_ar: string } | null
  clinic: { id: number; name_en: string; name_ar: string } | null
  service: {
    id: number
    name_en: string
    name_ar: string
    minutes: number
  } | null
  insurance: {
    payer: string
    class: string | null
    until: string | null
  } | null
  copay: { amount: number; self_pay: boolean }
  booked_by: { id: number; name: string } | null
  booked_at: string | null
  channel: "reception" | "walk_in" | "online" | "phone" | "referral" | null
  cancel_reason: string | null
  checkin: {
    id_verified: boolean
    insurance_valid: boolean
    contact_confirmed: boolean
    payment_method: PaymentMethod | null
    room: string | null
  } | null
  reminded: boolean
  timeline: {
    type: ApiTimelineType
    at: string
    by: string | null
    room: string | null
  }[]
  /** The home side of the visit (HOM-06). */
  visit: ApiHomeVisitDetail | null
}

export type ApiSlotState = "free" | "taken" | "held" | "past"
export type ApiSlots = {
  data: {
    date: string
    minutes: number
    slot_minutes: number
    unavailable:
      null | "clinic_closed" | "doctor_not_working" | "doctor_on_leave" | "too_far"
    slots: { time: string; minute: number; state: ApiSlotState }[]
  }
}

export type PaymentMethod = "mada" | "cash" | "later"
export type CancelReason =
  "patient_request" | "doctor_unavailable" | "booked_by_mistake"
export type ReminderTemplate = "reminder" | "confirm" | "late"

/** The visible range is read page by page; the API caps a range at 42 days. */
export const getAppointmentRows = (
  from: string,
  to: string,
  doctorIds: number[],
  page: number,
  signal?: AbortSignal,
) =>
  api.get<ApiRows>("/api/appointments", {
    query: {
      from,
      to,
      page,
      per_page: 500,
      ...Object.fromEntries(doctorIds.map((id, i) => [`doctor_ids[${i}]`, id])),
    },
    signal,
  })

export const getAppointmentTabCounts = (signal?: AbortSignal) =>
  api.get<ApiTabCounts>("/api/appointments/tab-counts", { signal })
export const getAppointmentDayCounts = (month: string, signal?: AbortSignal) =>
  api.get<{ data: ApiDayCount[] }>("/api/appointments/day-counts", {
    query: { month },
    signal,
  })
export const getBoardDoctors = (date: string, signal?: AbortSignal) =>
  api.get<{ data: ApiBoardDoctor[]; meta: { today: string } }>(
    "/api/appointments/board-doctors",
    { query: { date }, signal },
  )
export const getAppointment = (id: number, signal?: AbortSignal) =>
  api.get<{ data: ApiApptDetail }>(`/api/appointments/${id}`, { signal })
export const getDoctorSlots = (
  doctorId: number,
  date: string,
  minutes: number,
  ignore: number,
  signal?: AbortSignal,
) =>
  api.get<ApiSlots>(`/api/doctors/${doctorId}/slots`, {
    query: { date, minutes, ignore_appointment: ignore },
    signal,
  })

type Changed = { data: ApiApptRow }

export type CheckInBody = {
  id_verified: boolean
  insurance_valid: boolean
  contact_confirmed: boolean
  payment_method: PaymentMethod
  room: string
  copay_amount: number
}

export const checkInAppointment = (
  id: number,
  version: number,
  body: CheckInBody,
) =>
  api.post<Changed>(`/api/appointments/${id}/check-in`, { version, ...body })
export const callInAppointment = (id: number, version: number) =>
  api.post<Changed>(`/api/appointments/${id}/call-in`, { version })
export const finishAppointment = (id: number, version: number) =>
  api.post<Changed>(`/api/appointments/${id}/finish`, { version })
export const noShowAppointment = (
  id: number,
  version: number,
  rebookingLink: boolean,
) =>
  api.post<Changed & { no_show_count: number }>(
    `/api/appointments/${id}/no-show`,
    { version, rebooking_link: rebookingLink },
  )
export const cancelAppointment = (
  id: number,
  version: number,
  reason: CancelReason,
  notify: boolean,
) =>
  api.post<Changed>(`/api/appointments/${id}/cancel`, {
    version,
    reason,
    notify,
  })
export const rescheduleAppointment = (
  id: number,
  version: number,
  date: string,
  time: string,
  notify: boolean,
) =>
  api.post<Changed>(`/api/appointments/${id}/reschedule`, {
    version,
    date,
    time,
    notify,
  })
export const undoAppointment = (id: number) =>
  api.post<Changed>(`/api/appointments/${id}/undo`)
export const remindAppointment = (
  id: number,
  recipients: ("patient" | "guardian")[],
  template: ReminderTemplate,
  body: string,
) =>
  api.post<Changed>(`/api/appointments/${id}/reminders`, {
    recipients,
    template,
    body,
  })
/** The visible range and ticked doctors as a CSV built on the server; more than 10,000 rows is a 422 `export_too_large`. */
export const exportAppointments = (q: {
  from: string
  to: string
  doctorIds: number[]
  locale: "en" | "ar"
}) =>
  api.blob("/api/appointments/export", {
    query: {
      from: q.from,
      to: q.to,
      locale: q.locale,
      ...Object.fromEntries(q.doctorIds.map((id, i) => [`doctor_ids[${i}]`, id])),
    },
  })
