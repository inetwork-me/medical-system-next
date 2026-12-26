import { api } from "./client.ts"
import type { ApiPageMeta } from "./lab-samples.ts"

/** Lab > Results to validate (LAB-05): shapes and calls of /api/lab/validation-queue (docs/api/lab-validation.md in the API repo). */
export type ApiValidationOrder = {
  id: number
  no: string
  patient: { id: number; name_en: string; name_ar: string; initials: string }
  /** The first three tests. */
  tests: { code: string | null; name_en: string | null; name_ar: string | null }[]
  /** Critical, high and low values; null when they are not for this reader (not released, and not their own order). */
  flags: { C: number; H: number; L: number } | null
  /** The newest result among the submitted tests; the waiting time counts from it. */
  resulted_at: string | null
}

/** The critical value to call first. */
export type ApiValidationCritical = {
  order_no: string
  test: string
  analyte: { key: string; name_en: string; name_ar: string }
  value: number | null
  unit: string | null
  decimals: number
  patient: { name_en: string; name_ar: string }
  doctor: { name_en: string; name_ar: string } | null
  call_by: string
}

export type ApiValidationQueue = {
  data: ApiValidationOrder[]
  /** Null when nothing is left to call in, or when the reader may not know. */
  critical: { count: number; first: ApiValidationCritical } | null
  /** `now` is the server's clock. */
  meta: ApiPageMeta & { now: string }
}

export const getValidationQueue = (q: { page: number; perPage: number; refresh?: boolean }, signal?: AbortSignal) =>
  api.get<ApiValidationQueue>("/api/lab/validation-queue", { query: { page: q.page, per_page: q.perPage, refresh: q.refresh ? 1 : undefined }, signal })

export const exportValidationQueue = (locale: "en" | "ar") => api.blob("/api/lab/validation-queue/export", { query: { locale } })
