import type { ApiApptStatus, ApiTabCounts } from "./appointments.ts"
import { api } from "./client.ts"
import type { ApiHomeVisitStatus } from "./home-visits.ts"

/** Appointments > List (APT-02): shapes and calls of today's list and its CSV export (docs/api/appointments-list.md in the API repo). */

export type ApiApptChip = "all" | "waiting" | "withDoctor" | "completed" | "noShow" | "cancelled"
export const APPT_CHIPS: ApiApptChip[] = ["all", "waiting", "withDoctor", "completed", "noShow", "cancelled"]

/** The visit type filter: at the clinic, by video or at home. */
export type ApiApptPlace = "clinic" | "telehealth" | "home"

type Named = { name_en: string; name_ar: string }

/** One row of today's list. `start` and `end` are the Riyadh clock; `reminder_sent_at` stays null until a reminder is recorded. */
export type ApiApptListRow = {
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
  place: "clinic" | "home"
  home: { district: string; status: ApiHomeVisitStatus; overdue: boolean } | null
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
  data: ApiApptListRow[]
  meta: { date: string; page: number; per_page: number; total: number; last_page: number; counts: Record<ApiApptChip, number>; kpis: ApiApptKpis }
}

export const listAppointments = (chip: ApiApptChip, page: number, perPage: number, place: ApiApptPlace | null, signal?: AbortSignal) =>
  api.get<ApiApptList>("/api/appointments/list", { query: { date: "today", status: chip, page, per_page: perPage, place: place ?? undefined }, signal })

/** The CSV of the chip on screen, built on the server (more than 5,000 rows is a 422 `export_too_large`). */
export const exportAppointmentList = (chip: ApiApptChip, locale: "en" | "ar", place: ApiApptPlace | null) =>
  api.blob("/api/appointments/list/export", { query: { status: chip, locale, format: "csv", place: place ?? undefined } })

/** The numbers on the module tabs (APT-01). */
export type ApiApptTabCounts = ApiTabCounts["data"]
