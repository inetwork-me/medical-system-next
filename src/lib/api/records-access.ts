import { api } from "./client.ts"

/** Records > Access log (REC-14): shapes and calls of the list, a review, the CSV and the break-the-glass grant (docs/api/records-access.md in the API repo). */

export type ApiAccessFilter = "flagged" | "today" | "restricted" | "exports"
export const ACCESS_FILTERS: ApiAccessFilter[] = ["flagged", "today", "restricted", "exports"]

export type ApiAccessAction = "open" | "print" | "export" | "breakGlass"
export type ApiAccessFlag = "breakGlass" | "unusual" | "normal"
export type ApiAccessOutcome = "justified" | "askWhy" | "breach"
export type ApiBreakGlassReason = "emergency" | "consult" | "covering" | "other"

/** One row of the log. Times are UTC instants; show them in Asia/Riyadh. `patient` is null for an export of the log itself. */
export type ApiAccessEvent = {
  id: number
  at: string
  user: { id: number; name_en: string; name_ar: string } | null
  role: { key: string; name_en: string; name_ar: string } | null
  patient: { id: number; mrn: string; name_en: string; name_ar: string; gender: string | null; vip: boolean } | null
  action: ApiAccessAction
  pages: number | null
  why_en: string
  why_ar: string
  flag: ApiAccessFlag
  /** Break the glass: until when the access lasts. */
  until: string | null
  /** How long the file stayed open. */
  minutes: number | null
  review: { outcome: ApiAccessOutcome; at: string } | null
}

/** `flagged` is the flagged events nobody has reviewed (the chip and the tab badge); `today` is the events of the Riyadh day. */
export type ApiAccessCounts = { flagged: number; break_glass: number; today: number }

export type ApiAccessList = {
  data: ApiAccessEvent[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiAccessCounts }
}

export type ApiAccessQuery = { filter: ApiAccessFilter | null; q: string }

export const listAccessEvents = (view: ApiAccessQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiAccessList>("/api/records/access-events", { query: { filter: view.filter ?? undefined, q: view.q || undefined, page, per_page: perPage }, signal })

/** The CSV of the rows in view, built on the server (more than 5,000 rows is a 422 `export_too_large`). The export is logged as an event. */
export const exportAccessEvents = (view: ApiAccessQuery, locale: "en" | "ar") =>
  api.blob("/api/records/access-events/export", { query: { filter: view.filter ?? undefined, q: view.q || undefined, locale } })

export type ApiAccessReviewInput = { outcome: ApiAccessOutcome; note?: string }

/** `notified` is the number of staff chat messages sent ("Ask why" to the person, "Report a breach" to the records officers). */
export const reviewAccessEvent = (id: number, body: ApiAccessReviewInput) =>
  api.post<{ data: ApiAccessEvent; meta: { notified: number; counts: ApiAccessCounts } }>(`/api/records/access-events/${id}/review`, body)

export type ApiBreakGlassInput = { patient_id: number; reason: ApiBreakGlassReason; details: string }

/** Four hours of access to a restricted file; the privacy officers are told in staff chat. */
export const grantBreakGlass = (body: ApiBreakGlassInput) => api.post<{ data: ApiAccessEvent; meta: { notified: number } }>("/api/records/break-glass", body)
