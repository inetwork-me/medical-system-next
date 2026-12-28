import { api } from "./client.ts"
import type { ApiHomecareCancelReason } from "./homecare-requests.ts"

/** Home care > Visit history (HOM-05): shapes and the call of /api/homecare/history (docs/api/homecare-history.md in the API repo). */
export type ApiHomecareHistoryRow = {
  number: string
  status: "done" | "not_home" | "cancelled"
  date: string
  window_from: string
  window_to: string
  patient: { mrn: string; name_en: string | null; name_ar: string | null }
  service_en: string
  service_ar: string
  unit: string | null
  /** The nurse or therapist who went alone. */
  person: { name_en: string | null; name_ar: string | null } | null
  arrived_at: string | null
  /** After the end of the window; 0 is on time, null when nobody arrived. */
  late_minutes: number | null
  minutes_on_site: number | null
  cancel_reason: ApiHomecareCancelReason | null
  /** Null when no tracking link was sent. */
  link_opened: boolean | null
}
/** `from` and `to` empty: the last 30 days. */
export type ApiHomecareHistoryFilter = { unit: number | null; from: string | null; to: string | null }
type Meta = { page: number; per_page: number; more: boolean; from: string; to: string }
/** The counts and the ambulances come with page 1 only. */
export type ApiHomecareHistoryCounts = { total: number; on_time_percent: number | null; units: { id: number; number: string }[] }
export type ApiHomecareHistory = { data: ApiHomecareHistoryRow[]; meta: Meta & Partial<ApiHomecareHistoryCounts> }

export const listHomecareHistory = (f: ApiHomecareHistoryFilter, page: number, signal?: AbortSignal) => {
  const q = new URLSearchParams({ page: String(page) })
  if (f.unit !== null) q.set("unit", String(f.unit))
  if (f.from && f.to) {
    q.set("from", f.from)
    q.set("to", f.to)
  }
  return api.get<ApiHomecareHistory>(`/api/homecare/history?${q}`, { signal })
}
