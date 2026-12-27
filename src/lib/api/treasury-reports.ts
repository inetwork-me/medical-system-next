import { api } from "./client.ts"
import type { ApiScheduleFrequency } from "./reports-schedules.ts"

/** Treasury > Reports (TRY-09): shapes and calls of /api/treasury/reports (docs/api/treasury-reports.md in the API repo). */
type Text = { en: string; ar: string }
type By = { name_en: string | null; name_ar: string | null }

export type ApiTreasuryReportArea = "treasury" | "bank" | "collections"
export type ApiTreasuryReportRow = {
  key: string
  area: ApiTreasuryReportArea
  name: Text
  description: Text
  /** Riyadh time; null when it never ran at the branch. */
  last_run_at: string | null
  /** `day`: weekly 0 = Sunday to 6, monthly 1 to 28, daily 0. `time` is Riyadh time, "08:00". */
  schedule: { frequency: ApiScheduleFrequency; day: number; time: string } | null
}
/** A long report the queue makes, or made, for the signed-in person. */
export type ApiTreasuryReportFile = {
  id: number
  key: string
  name: Text
  from: string
  to: string
  treasury_id: number | null
  status: "queued" | "ready" | "failed"
  rows: number | null
  at: string
  by: By
}
/** An export of the ledger that was kept. Only a CSV can be downloaded again: a print is drawn in the browser. */
export type ApiTreasuryReportCopy = { code: string; accounts: string[]; month: string; format: "pdf" | "csv"; languages: ("ar" | "en")[]; at: string; by: By }
export type ApiTreasuryReportList = {
  reports: ApiTreasuryReportRow[]
  files: ApiTreasuryReportFile[]
  /** null while the Ledger tab is off. */
  ledger: { exports: ApiTreasuryReportCopy[] } | null
}
/** Days in Riyadh, both included; `treasury` null is all treasuries. */
export type ApiTreasuryReportInput = { treasury: number | null; from: string; to: string; locale: "en" | "ar" }

const ROOT = "/api/treasury/reports"

export const listTreasuryReports = (signal?: AbortSignal) => api.get<{ data: ApiTreasuryReportList }>(ROOT, { signal })

/** The CSV, or the queued run when the report is long: ask `getTreasuryReportRun` until it is ready. */
export async function runTreasuryReport(key: string, { treasury, ...body }: ApiTreasuryReportInput): Promise<{ file: Blob; run: null } | { file: null; run: ApiTreasuryReportFile }> {
  const blob = await api.postBlob(`${ROOT}/${key}/run`, treasury === null ? body : { ...body, treasury })
  if (!blob.type.includes("json")) return { file: blob, run: null }
  return { file: null, run: (JSON.parse(await blob.text()) as { data: ApiTreasuryReportFile }).data }
}
export const getTreasuryReportRun = (id: number, signal?: AbortSignal) => api.get<{ data: ApiTreasuryReportFile }>(`${ROOT}/runs/${id}`, { signal })
export const getTreasuryReportFile = (id: number) => api.blob(`${ROOT}/runs/${id}/file`)
export const getTreasuryLedgerFile = (code: string, lang: "ar" | "en") => api.blob(`/api/treasury/ledger/exports/${code}/file`, { query: { lang } })
