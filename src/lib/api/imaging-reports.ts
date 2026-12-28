import { api } from "./client.ts"
import { queuedExport } from "./queued-export.ts"
import type { ApiImagingModality } from "./imaging-exams.ts"
import type { ApiImagingRescanReason } from "./imaging-order-page.ts"

/** Imaging > Reports (IMG-10): shapes and calls of /api/imaging/reports (docs/api/imaging-reports.md in the API repo). Counts and rates only. */
export type ApiImagingMonthReport = {
  /** The days the figures cover, "YYYY-MM-DD": the first of this month in the main calendar to today. */
  from: string
  to: string
  /** The same days of the month before. */
  compared_from: string
  compared_to: string
  /** `change_pct` is null when the days compared with had no exam. */
  exams: { done: number; change_pct: number | null }
  /** A rate with nothing to divide by is null. */
  routine: { hours: number | null; target_hours: number }
  stat: { pct: number | null; target_pct: number }
  repeat: { pct: number | null; target_pct: number; scans: number; rescans: number }
  /** `longest_minutes`: the longest wait of the late findings, null when none is late. */
  critical: { on_time: number; total: number; late: number; longest_minutes: number | null }
  /** The working days of the last two weeks, today last. */
  per_day: { day: string; exams: number }[]
  top_exams: { code: string; name_en: string; name_ar: string; exams: number }[]
  reasons: { reason: ApiImagingRescanReason; rescans: number }[]
  by_type: { modality: ApiImagingModality; exams: number }[]
  /** Null: the imaging clinic has no opening hours. `pct` is null for a scanner that was down for all of them. */
  scanners: { code: string; pct: number | null }[] | null
}

export const getImagingMonthReport = (signal?: AbortSignal) => api.get<{ data: ApiImagingMonthReport }>("/api/imaging/reports/summary", { signal })

/** The xlsx of the same figures, made by the queue. Null when it takes longer than two minutes. */
export const exportImagingMonthReport = (locale: "en" | "ar", signal: AbortSignal) => queuedExport("/api/imaging/reports/export", { locale }, signal)
