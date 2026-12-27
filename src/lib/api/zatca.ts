import { api } from "./client.ts"

/** Settings > Integrations > ZATCA (SET-13): shapes and calls of /api/settings/integrations/zatca (docs/api/settings-zatca.md in the API repo). */
export type ApiZatcaUnit = {
  /** Null for a branch that was never onboarded: no unit code and no certificate date. */
  id: number | null
  branch_id: number
  branch_en: string
  branch_ar: string
  unit_code: string | null
  /** Gregorian day, YYYY-MM-DD. */
  certificate_valid_until: string | null
  /** Below zero when the certificate has ended. */
  days_left: number | null
  /** `expiring`: 30 days or fewer left, or ended. */
  status: "ok" | "expiring" | "none"
  today: number
}

export type ApiZatcaWarning = {
  id: number
  rule_code: string
  invoice_no: string
  text_en: string
  text_ar: string
  /** ISO 8601 with offset. */
  at: string
  /** The invoice page reads the session branch only. */
  in_session_branch: boolean
}

export type ApiZatcaPage = {
  /** False until the ZATCA integration is built. */
  connected: boolean
  /** Stored per group at onboarding (D224); null before that. */
  phase: number | null
  environment: "simulation" | "production" | null
  units: ApiZatcaUnit[]
  today: { total: number; cleared: number; reported: number; rejected: number; pending: number }
  warnings: ApiZatcaWarning[]
}

export const getZatca = (signal?: AbortSignal) => api.get<{ data: ApiZatcaPage }>("/api/settings/integrations/zatca", { signal })

/** Every unit and every warning as a CSV (the API also writes the export row). */
export const exportZatcaLog = () => api.blob("/api/settings/integrations/zatca/log")
