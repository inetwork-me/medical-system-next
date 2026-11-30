import { api } from "./client.ts"

/** Lab > Test catalog (LAB-01): shapes and calls of /api/lab/tests (docs/api/lab-catalog.md in the API repo). */
export type ApiLabSection = "chemistry" | "hematology" | "hormones" | "microbiology" | "urine"
export type ApiLabTube = "gold" | "lav" | "blue" | "grey" | "green" | "red" | "urine" | "bottle"
export type ApiLabSampleType = "serum" | "plasma" | "wholeBlood" | "urine"
export type ApiLabResultType = "number" | "text" | "posneg"

export type ApiLabTestRow = {
  id: number
  code: string
  name_en: string
  name_ar: string
  section: ApiLabSection
  type: "single" | "panel"
  tube: ApiLabTube
  tat_routine_h: number
  tat_stat_h: number
  price_sar: number
  active: boolean
}

/** What every answer carries: the card counts and the next free code of each section (Add test needs no second call). */
export type LabCatalogMeta = {
  counts: { tests: number; panels: number }
  next_codes: Record<ApiLabSection, string>
}

export type LabTestList = {
  data: ApiLabTestRow[]
  meta: LabCatalogMeta & { page: number; per_page: number; total: number; last_page: number }
}
export type LabTestOne = { data: ApiLabTestRow; meta: LabCatalogMeta }

export type LabTestQuery = { search: string; section: ApiLabSection | null; panel: boolean }

export type ApiLabRange = { sex: "male" | "female" | null; min_months: number | null; max_months: number | null; low: number; high: number }

export type NewLabTestInput = {
  name_en: string
  name_ar: string
  code: string
  section: ApiLabSection
  type: "single" | "panel"
  tube: ApiLabTube
  volume_ml: number
  analyzer: string
  sample_type: ApiLabSampleType
  fasting_required: boolean
  tat_routine_h: number
  tat_stat_h: number
  price_sar: number
  sbs_code?: string
  unit: string
  result_type: ApiLabResultType
  decimals: number
  ranges: ApiLabRange[]
  crit_low?: number
  crit_high?: number
  delta_pct?: number
  active: boolean
}

export const listLabTests = (q: LabTestQuery, page: number, signal?: AbortSignal) =>
  api.get<LabTestList>("/api/lab/tests", {
    query: { search: q.search.trim() || undefined, section: q.section ?? undefined, panel: q.panel ? 1 : undefined, page: page > 1 ? page : undefined },
    signal,
  })

export const addLabTest = (body: NewLabTestInput) => api.post<LabTestOne>("/api/lab/tests", body)
export const setLabTestActive = (id: number, active: boolean) => api.patch<LabTestOne>(`/api/lab/tests/${id}`, { active })
export const exportLabTests = (locale: "en" | "ar") => api.blob("/api/lab/tests/export", { query: { locale } })
