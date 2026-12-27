import { api } from "./client.ts"
import type { ApiRejectReason } from "./lab-samples.ts"

/** Lab > Reports (LAB-10): shapes and calls of /api/lab/reports/month (docs/api/lab-reports.md in the API repo). Counts and rates only. */
export type ApiLabMonthReport = {
  /** "YYYY-MM". */
  month: string
  /** The days the figures cover, "YYYY-MM-DD"; `to` is today for this month. */
  from: string
  to: string
  /** The month before, "YYYY-MM". */
  compared_with: string
  today: string
  /** `change_pct` is null when the month before had no test. */
  tests: { done: number; change_pct: number | null }
  /** A rate with nothing to divide by is null. */
  routine: { hours: number | null; target_hours: number }
  stat: { pct: number | null; target_pct: number }
  rejected: { pct: number | null; target_pct: number; samples: number }
  /** `late_minutes`: the average minutes past the limit, null when no late value was called in yet. */
  critical: { on_time: number; total: number; late: number; late_minutes: number | null }
  /** The last ten working days (Sunday to Thursday). */
  per_day: { day: string; tests: number }[]
  top_tests: { code: string; name_en: string; name_ar: string; tests: number }[]
  reasons: { reason: ApiRejectReason; samples: number }[]
}

export const getLabMonthReport = (signal?: AbortSignal) => api.get<{ data: ApiLabMonthReport }>("/api/lab/reports/month", { signal })

export const exportLabMonthReport = (locale: "en" | "ar") => api.blob("/api/lab/reports/month/export", { query: { locale } })
