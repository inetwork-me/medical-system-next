import { api } from "./client.ts"

/** Dashboard > today at a glance (DASH-03): shapes and calls (docs/api/dashboard-today.md in the API repo). */

export type ApiDashboardWidget = "kpis" | "appointments"
export type ApiDashboardSection = "kpis" | "visits" | "attention" | "appointments" | "beds"

type Named = { name_en: string; name_ar: string }

/** A part is null when the user may not read it. Parts with no source yet (visits, critical, attention, beds) are not sent. */
export type ApiDashboardKpis = {
  total_patients: { value: number; delta_pct: number | null } | null
  appointments_today: { value: number; delta: number } | null
  average_wait: { minutes: number | null; delta_minutes: number | null } | null
}

export type ApiDashboardAppointment = {
  id: number
  /** The Riyadh clock, "HH:mm". */
  start: string
  status: "booked" | "confirmed" | "arrived" | "with_doctor" | "completed" | "no_show" | "cancelled"
  patient: ({ id: number; mrn: string } & Named) | null
  doctor: ({ title_en: string | null; title_ar: string | null } & Named) | null
}

export type ApiDashboardAppointments = { scheduled: number; remaining_this_hour: number; rows: ApiDashboardAppointment[] }

export type ApiDashboardToday = {
  data: {
    branch: { id: number } & Named
    updated_at: string
    kpis?: ApiDashboardKpis | null
    appointments?: ApiDashboardAppointments | null
  }
}

/** The first view, or only the parts in `widgets` (a widget's Refresh). */
export const getDashboardToday = (widgets?: ApiDashboardWidget[], signal?: AbortSignal) =>
  api.get<ApiDashboardToday>("/api/dashboard/today", { query: { widgets: widgets?.join(",") }, signal })

/** One CSV with a titled block per section, built on the server (D33). */
export const exportDashboard = (sections: ApiDashboardSection[], locale: "en" | "ar") => {
  const q = new URLSearchParams({ locale, format: "csv" })
  for (const s of sections) q.append("sections[]", s)
  return api.blob(`/api/dashboard/today/export?${q}`)
}
