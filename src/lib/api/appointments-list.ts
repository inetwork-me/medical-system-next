import { api } from "./client.ts"

/** Appointments > List (APT-02): shapes and calls of today's list and its CSV export (docs/api/appointments-list.md in the API repo). */

export type ApiApptStatus = "booked" | "confirmed" | "arrived" | "with_doctor" | "completed" | "no_show" | "cancelled"
export type ApiApptChip = "all" | "waiting" | "withDoctor" | "completed" | "noShow" | "cancelled"
export const APPT_CHIPS: ApiApptChip[] = ["all", "waiting", "withDoctor", "completed", "noShow", "cancelled"]

type Named = { name_en: string; name_ar: string }

/** One row of today's list. `start` and `end` are the Riyadh clock; `reminder_sent_at` stays null until a reminder is recorded. */
export type ApiApptRow = {
  id: number
  start_at: string
  end_at: string
  start: string
  end: string
  minutes: number
  status: ApiApptStatus
  /** The row's version: the status changes take it, so a stale click is refused. */
  version: number
  telehealth: boolean
  patient: ({ id: number; mrn: string } & Named) | null
  doctor: ({ id: number; title_en: string | null; title_ar: string | null } & Named) | null
  clinic: ({ id: number } & Named) | null
  reason: { en: string; ar: string } | null
  reminder_sent_at: string | null
}

export type ApiApptKpis = {
  today: number
  today_delta: number
  waiting: number
  average_wait_minutes: number | null
  completed: number
  completed_percent: number
  no_show: number
  no_show_week_percent: number | null
}

export type ApiApptList = {
  data: ApiApptRow[]
  meta: { date: string; page: number; per_page: number; total: number; last_page: number; counts: Record<ApiApptChip, number>; kpis: ApiApptKpis }
}

export const listAppointments = (chip: ApiApptChip, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiApptList>("/api/appointments/list", { query: { date: "today", status: chip, page, per_page: perPage }, signal })

/** The CSV of the chip on screen, built on the server (more than 5,000 rows is a 422 `export_too_large`). */
export const exportAppointments = (chip: ApiApptChip, locale: "en" | "ar") =>
  api.blob("/api/appointments/list/export", { query: { status: chip, locale, format: "csv" } })

/** The status changes the list's row menu makes without a dialog (the endpoints of the calendar story, APT-01). Each takes the row's version. */
export const callInAppointment = (id: number, version: number) => api.post<{ data: { id: number; status: ApiApptStatus; version: number } }>(`/api/appointments/${id}/call-in`, { version })
export const finishAppointment = (id: number, version: number) => api.post<{ data: { id: number; status: ApiApptStatus; version: number } }>(`/api/appointments/${id}/finish`, { version })
/** Puts back the last change of the same user, within two minutes. */
export const undoAppointment = (id: number) => api.post<{ data: { id: number; status: ApiApptStatus; version: number } }>(`/api/appointments/${id}/undo`)

/** The numbers on the module tabs (APT-01): today's appointments for Calendar and List, arrived patients for Waiting room. */
export type ApiApptTabCounts = { today: string; calendar: number; list: number; waiting: number }
export const getAppointmentTabCounts = (signal?: AbortSignal) => api.get<{ data: ApiApptTabCounts }>("/api/appointments/tab-counts", { signal })
