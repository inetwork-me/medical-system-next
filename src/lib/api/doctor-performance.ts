import { api } from "./client.ts"

/** Doctors > Doctor page > Performance (DOC-09): shape and call of /api/doctors/{id}/performance (docs/api/doctor-performance.md in the API repo). */
export type ApiDoctorPerformanceKey = "visits" | "consult" | "wait" | "no_show" | "return" | "rating" | "revenue"
export type ApiDoctorPerformanceResult = "better" | "worse" | "same"

export type ApiDoctorPerformanceMeasure = {
  key: ApiDoctorPerformanceKey
  /** The doctor's figure for the month so far; null when there is nothing to measure (or no source yet). */
  mine: number | null
  /** The clinic average over its active doctors; null when there is none. */
  clinic: number | null
  higher_is_better: boolean
  /** Null when either side has no figure. */
  result: ApiDoctorPerformanceResult | null
}

export type ApiDoctorPerformance = {
  doctor: { id: number; name_en: string; name_ar: string; female: boolean }
  clinic: { id: number; name_en: string; name_ar: string } | null
  /** Six calendar months, oldest first, as YYYY-MM; the last is the current month so far. */
  months: { month: string; visits: number; current: boolean }[]
  /** There is no source for reviews yet: `available` is false and `items` is empty. */
  reviews: { available: boolean; rating: number | null; count: number | null; items: { stars: number; text: string; by: string; date: string }[] }
  compare: { from: string; to: string; doctors: number; measures: ApiDoctorPerformanceMeasure[] }
  /** False for a reader without the Reports permission: the revenue measure is then left out. */
  can: { revenue: boolean }
}

export const getDoctorPerformance = (doctor: number, signal?: AbortSignal) =>
  api.get<{ data: ApiDoctorPerformance }>(`/api/doctors/${doctor}/performance`, { signal })
