import { api } from "./client.ts"
import type { ApiPhysioMissReason } from "./physio-today.ts"

/** Physiotherapy > Reports (PHY-12): shapes and calls of /api/physiotherapy/reports (docs/api/physiotherapy-reports.md in the API repo). Counts and rates only. */
export type ApiPhysioMonthReport = {
  /** The days the figures cover, "YYYY-MM-DD": the first of this month in the clinic's main calendar to today. */
  from: string
  to: string
  /** The same days of the month before. */
  compared_from: string
  compared_to: string
  /** `change_pct` is null when the days compared with had no session. */
  sessions: { done: number; change_pct: number | null }
  /** A rate with nothing to divide by is null. */
  attendance: { pct: number | null; target_pct: number }
  signed: { pct: number | null; target_pct: number }
  missed: { total: number; pct: number | null; target_pct: number }
  /** Plans with a goal; those neither reaching nor slow have no second result yet. */
  goals: { reaching: number; slow: number; plans: number }
  /** The working days of the physiotherapy clinic, 0 is Sunday; empty without opening hours. */
  weekdays: number[]
  /** The working days of the last two weeks, today last. */
  per_day: { day: string; sessions: number }[]
  /** Null: the other conditions together. */
  conditions: { code: string | null; name_en: string | null; name_ar: string | null; sessions: number }[]
  /** Null: missed without a reason. */
  reasons: { reason: ApiPhysioMissReason | null; sessions: number }[]
}

export const getPhysioMonthReport = (signal?: AbortSignal) => api.get<{ data: ApiPhysioMonthReport }>("/api/physiotherapy/reports/summary", { signal })

export const exportPhysioMonthReport = (locale: "en" | "ar") => api.blob("/api/physiotherapy/reports/export", { query: { locale } })
