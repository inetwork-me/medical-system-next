import { api } from "./client.ts"
import { filterQuery, type ApiReportsFilters } from "./reports.ts"

/**
 * Reports > Clinical dashboard (REP-04): shape and call of GET /api/reports/dashboards/clinical (docs/api/reports-clinical.md in the
 * API repo). Counts, rates and ICD-10 codes only, never a patient. A figure with no source yet (lab turnaround, the antibiotic share,
 * the quality indicators) or no data in the period is null, and the page says "Not available yet".
 */
export type ApiClinicalDiagnosis = { code: string; name_en: string | null; name_ar: string | null; visits: number }

export type ApiClinicalQualityId = "hba1c" | "bp_control" | "colds_antibiotics" | "child_vaccines" | "critical_calls"

/** `ceiling` is true when the goal is a maximum ("Goal under 20%"). */
export type ApiClinicalQualityIndicator = { id: ApiClinicalQualityId; goal_pct: number; ceiling: boolean; value_pct: number | null }

export type ApiReportsClinical = {
  period: { from: string; to: string; compare: boolean; compare_from: string | null; compare_to: string | null; whole_month: boolean }
  filters: ApiReportsFilters
  kpis: {
    top_diagnosis: ApiClinicalDiagnosis | null
    lab_turnaround: { hours: number | null; goal_hours: number }
    /** Percent of the visits with a diagnosis; `before` is null when the comparison is off or has no visit with a diagnosis. */
    returns_30: { now: number | null; before: number | null }
    prescriptions: { count: number; antibiotics_pct: number | null; goal_pct: number }
  }
  /** The five most frequent main diagnoses, most visits first. */
  top_diagnoses: ApiClinicalDiagnosis[]
  /** `tests` stays null until lab results are released on the API (the lab release page is not built). */
  lab_turnaround: { goal_hours: number; tests: null }
  /** This quarter so far. */
  quality: { from: string; to: string; indicators: ApiClinicalQualityIndicator[] }
  as_of: string
  can: { export: boolean; schedule: boolean }
}

export const getReportsClinical = (f: ApiReportsFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiReportsClinical }>("/api/reports/dashboards/clinical", { query: filterQuery(f), signal })
