import { api } from "./client.ts"
import type { ApiHomecareRequest } from "./homecare-requests.ts"
import type { ApiHomecareUnit } from "./homecare-units.ts"

/** Home care > Live map (HOM-04): shapes and the call of /api/homecare/overview (docs/api/homecare-overview.md in the API repo). */
type Patient = { number: string; patient_en: string | null; patient_ar: string | null }
type OnUnit = { unit: { id: number; number: string } }
type Entered = { entered_at: string; by_en: string | null; by_ar: string | null }
/** `key` stays the same as long as the cause does. `at` is when the cause began. */
export type ApiHomecareAlert = { key: string; at: string } & (
  | ({ kind: "urgent_waiting"; unit: null } & Patient)
  /** `patient_phone` is the guardian's for a patient under 18. */
  | ({ kind: "late"; patient_phone: string | null; crew_phone: string | null } & Patient & OnUnit)
  | ({ kind: "over_time"; of: number } & Patient & OnUnit)
  | ({ kind: "oxygen"; level: number } & OnUnit & Entered)
  | ({ kind: "cold_box"; box: "lab_cold_box" | "vaccine_cold_box"; temp: number } & OnUnit & Entered)
  | ({ kind: "no_check" | "maintenance" } & OnUnit)
)

export type ApiHomecareOverviewData = {
  city_en: string | null
  city_ar: string | null
  /** Of the whole branch, not only the rows shown. */
  counts: { units: number; on_duty: number; on_the_way: number; at_patient: number; available: number; waiting: number; alerts: number }
  next_arrival: string | null
  on_site: { unit: string; arrived_at: string } | null
  free: { unit: string; base: string } | null
  oldest_at: string | null
  units: Omit<ApiHomecareUnit, "waiting">[]
  waiting: ApiHomecareRequest[]
  alerts: ApiHomecareAlert[]
}

/** `data` is null when nothing changed since the version that was sent. */
export type ApiHomecareOverview = { data: ApiHomecareOverviewData | null; meta: { version: string; read_at: string } }

export const getHomecareOverview = (since: string | null, signal?: AbortSignal) => api.get<ApiHomecareOverview>(`/api/homecare/overview${since ? `?since=${encodeURIComponent(since)}` : ""}`, { signal })
