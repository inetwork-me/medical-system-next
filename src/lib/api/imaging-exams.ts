import { api } from "./client.ts"

/** Imaging > Exam catalog (IMG-01): shapes and calls of /api/imaging/exams (docs/api/imaging-catalog.md in the API repo). Reference data, no patient. */
export type ApiImagingModality = "ct" | "mr" | "xr" | "us" | "mg" | "dx" | "fl" | "nm"
export type ApiImagingPrepTone = "none" | "prep" | "safety"
export type ApiImagingTypeFilter = "ct" | "mr" | "xr" | "us" | "other"

export type ApiImagingExam = {
  code: string
  name_en: string
  name_ar: string
  modality: ApiImagingModality
  prep_en: string | null
  prep_ar: string | null
  prep_tone: ApiImagingPrepTone
  routine_report_minutes: number
  /** Cash price before VAT, whole riyals; null when Billing is off or the exam has no price at this branch. */
  price_sar: number | null
  active: boolean
}

/** Over the whole catalog: neither the search nor the type changes them. */
export type ApiImagingExamCounts = { exams: number; types: number }

export type ApiImagingExamList = {
  data: ApiImagingExam[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiImagingExamCounts; billing: boolean }
}

/** The next free code of each type; null when a type has no free number left. */
export type ApiImagingNextCodes = Record<ApiImagingModality, string | null>

export type ApiImagingExamOptions = {
  scanners: { id: number; code: string; modality: ApiImagingModality; strength: string | null }[]
  templates: { id: number; name_en: string; name_ar: string }[]
  next_codes: ApiImagingNextCodes
}

export type ApiImagingExamInput = {
  code: string
  name_en: string
  name_ar: string
  modality: ApiImagingModality
  contrast: boolean
  scanner_ids: number[]
  any_scanner: boolean
  to_partner: boolean
  slot_minutes: number
  body_part: string
  position: string
  needs_safety_form: boolean
  routine_report_minutes: number
  stat_report_minutes: number
  /** Left out when Billing is off. */
  price_sar?: number
  sbs_code: string
  report_template_id: number
  report_style: "structured" | "free"
  groups: { kind: "adults" | "children"; sex: "male" | "female" | null; from_years: number; to_years: number | null }[]
  sedation_under_years: number | null
  max_weight_kg: number | null
  repeat_days: number | null
  active: boolean
}

export type ApiImagingExamSaved = { data: ApiImagingExam; meta: { counts: ApiImagingExamCounts; next_codes: ApiImagingNextCodes } }

export type ApiImagingExamQuery = { search: string; type: ApiImagingTypeFilter | null }

const query = (q: ApiImagingExamQuery) => ({ search: q.search.trim() || undefined, type: q.type ?? undefined })

export const listImagingExams = (q: ApiImagingExamQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiImagingExamList>("/api/imaging/exams", { query: { ...query(q), page: page > 1 ? page : undefined }, signal })

export const getImagingExamOptions = (signal?: AbortSignal) => api.get<{ data: ApiImagingExamOptions }>("/api/imaging/exams/options", { signal })

/** 422 with a `code` field error when the code is already used. */
export const addImagingExam = (body: ApiImagingExamInput) => api.post<ApiImagingExamSaved>("/api/imaging/exams", body)

export const setImagingExamActive = (code: string, active: boolean) => api.patch<{ data: ApiImagingExam }>(`/api/imaging/exams/${encodeURIComponent(code)}`, { active })

export const exportImagingExams = (q: ApiImagingExamQuery, locale: "en" | "ar") => api.blob("/api/imaging/exams/export", { query: { ...query(q), locale } })
