import { api } from "./client.ts"

/** Appointments > Reports > one report (APT-07): shapes and call of /api/appointments/reports/{report} (docs/api/appointments-report.md in the API repo). */

export type ApiAppointmentReportKey = "volume" | "no-shows" | "utilisation" | "waiting-time" | "channels" | "reminders"
export type ApiAppointmentReportPeriodKey = "latest" | "previous" | "earliest"
/** A clinic and a doctor are an id as text, or "all". */
export type ApiAppointmentReportFilters = { period: ApiAppointmentReportPeriodKey; clinic: string; doctor: string }
export type ApiAppointmentReportPeriod = { key: ApiAppointmentReportPeriodKey; from: string; to: string; compare_from: string; compare_to: string }
export type ApiAppointmentReportName = { name_en: string; name_ar: string }
export type ApiAppointmentReportClinic = ApiAppointmentReportName & { id: number }
export type ApiAppointmentReportDoctor = ApiAppointmentReportName & { id: number; clinic_id: number | null }

type DoctorRow = ApiAppointmentReportName & { id: number; clinic_en: string | null; clinic_ar: string | null }
/** A figure of the period and of the same number of days before it. Null: nothing to measure. */
type Compared = { now: number | null; before: number | null }

export type ApiAppointmentVolumeRow = DoctorRow & { booked: number; completed: number; cancelled: number; no_shows: number; completion_pct: number | null }
export type ApiAppointmentUtilisationRow = DoctorRow & { available_minutes: number; booked_minutes: number; pct: number | null; idle_slots: number; overtime_minutes: number }
export type ApiAppointmentWaitRow = DoctorRow & { minutes: number }
export type ApiAppointmentLongWait = ApiAppointmentReportName & {
  visit_id: number
  minutes: number
  patient_id: number
  doctor_en: string | null
  doctor_ar: string | null
  checked_in_at: string
  called_in_at: string | null
}
export type ApiAppointmentLeadBucket = "same" | "one" | "two" | "four" | "eight" | "fifteen"
export type ApiAppointmentCancelReason = "patient" | "rescheduled" | "doctor" | "mistake" | "none"

export type ApiAppointmentReportFigures = {
  volume: {
    kpis: {
      appointments: { now: number; before: number }
      daily_average: { now: number | null; open_days: number }
      completed: { pct: number | null; count: number }
      telehealth: { pct: number | null; before_pct: number | null }
    }
    per_day: { day: string; value: number }[]
    fridays_closed: boolean
    by_clinic: (ApiAppointmentReportClinic & { value: number })[]
    by_doctor: ApiAppointmentVolumeRow[]
  }
  "no-shows": {
    kpis: {
      rate: Compared
      cancellations: { count: number; pct: number | null }
      late: number
      /** Null for a role without the Reports permission. `sar` is null when no lost slot has a price. */
      lost: { sar: number | null; slots: number } | null
    }
    /** Sunday to Saturday. */
    by_weekday: (number | null)[]
    reasons: Record<ApiAppointmentCancelReason, number>
  }
  utilisation: {
    kpis: {
      utilisation: Compared
      idle: { minutes: number; slots: number }
      overbooked: { days: number; doctor: ApiAppointmentReportName | null }
      /** `weekday` 0 is Sunday. */
      busiest: { hour: number | null; weekday: number | null }
    }
    /** Sunday to Thursday by 08:00 to 15:00. */
    heat: { avg: number; level: number }[][]
    by_doctor: ApiAppointmentUtilisationRow[]
  }
  "waiting-time": {
    kpis: {
      average: Compared
      median: Compared
      over_30: { count: number; pct: number | null }
      longest: { minutes: number; clinic: ApiAppointmentReportName } | null
    }
    by_hour: { hour: number; minutes: number | null }[]
    by_doctor: ApiAppointmentWaitRow[]
    longest: ApiAppointmentLongWait[]
  }
  channels: {
    appointments: number
    lead: { average_days: number | null; same_day_pct: number | null }
    buckets: Record<ApiAppointmentLeadBucket, number | null>
  }
  /** No reminder service is connected, so there is no figure. */
  reminders: Record<string, never> | []
}

export type ApiAppointmentReport<K extends ApiAppointmentReportKey = ApiAppointmentReportKey> = {
  report: K
  filters: { period: ApiAppointmentReportPeriodKey; clinic_id: number | null; doctor_id: number | null }
  period: ApiAppointmentReportPeriod
  periods: ApiAppointmentReportPeriod[]
  clinics: ApiAppointmentReportClinic[]
  doctors: ApiAppointmentReportDoctor[]
  /** True while the first summary of a branch is still being made: no figures yet, ask again. */
  building: boolean
  as_of: string | null
  can: { export: boolean }
  figures: ApiAppointmentReportFigures[K] | null
}

export const getAppointmentReport = <K extends ApiAppointmentReportKey>(report: K, f: ApiAppointmentReportFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiAppointmentReport<K> }>(`/api/appointments/reports/${report}`, { query: { period: f.period, clinic_id: f.clinic, doctor_id: f.doctor }, signal })
