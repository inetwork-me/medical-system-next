import { api } from "./client.ts"

/** Doctors > Reports (DOC-05): shapes and calls of /api/doctors/report (docs/api/doctor-report.md in the API repo). */

export type ApiDoctorReportClinic = { id: number; name_en: string; name_ar: string; short_en: string; short_ar: string }

/** One ranked doctor. Null figures have no source: utilisation needs the doctor's hours, the rating needs reviews (not built). */
export type ApiDoctorReportRow = {
  id: number
  name_en: string
  name_ar: string
  female: boolean
  clinic: ApiDoctorReportClinic | null
  visits: number
  utilisation: number | null
  consult_minutes: number | null
  no_show_pct: number | null
  rating: number | null
  /** SAR before VAT. */
  revenue: number
}

export type ApiDoctorReport = {
  data: ApiDoctorReportRow[]
  meta: { from: string; to: string; page: number; per_page: number; total: number; last_page: number; rating_available: boolean }
}

export const getDoctorReport = (page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiDoctorReport>("/api/doctors/report", { query: { page, per_page: perPage }, signal })

/** The xlsx of every ranked row, built on the server. */
export const exportDoctorReport = (locale: "en" | "ar") => api.blob("/api/doctors/report/export", { query: { locale } })
