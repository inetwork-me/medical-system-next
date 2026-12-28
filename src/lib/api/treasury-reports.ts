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
/** A report the queue makes, or made, for the signed-in person. The list holds the large ones. */
export type ApiTreasuryReportFile = {
  id: number
  key: string
  name: Text
  from: string
  to: string
  treasury_id: number | null
  status: "queued" | "ready" | "failed"
  rows: number | null
  /** More than 5,000 rows. */
  large: boolean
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

export const getTreasuryReportRun = (id: number, signal?: AbortSignal) => api.get<{ data: ApiTreasuryReportFile }>(`${ROOT}/runs/${id}`, { signal })
export const getTreasuryReportFile = (id: number) => api.blob(`${ROOT}/runs/${id}/file`)

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * Asks for a report; the queue makes it. A large one comes back as its run at once (it gets a line in the list). For any other this asks until it is
 * ready (two minutes at most) and gives the CSV. `signal` stops the asking.
 */
export async function runTreasuryReport(key: string, { treasury, ...body }: ApiTreasuryReportInput, signal: AbortSignal): Promise<{ file: Blob | null; run: ApiTreasuryReportFile }> {
  const { data: run } = await api.post<{ data: ApiTreasuryReportFile }>(`${ROOT}/${key}/run`, treasury === null ? body : { ...body, treasury })
  if (run.large) return { file: null, run }
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await getTreasuryReportRun(run.id, signal)).data
    if (status === "ready") return { file: await getTreasuryReportFile(run.id), run }
    if (status === "failed") break
  }
  throw new Error("The report was not made.")
}

export const getTreasuryLedgerFile = (code: string, lang: "ar" | "en") => api.blob(`/api/treasury/ledger/exports/${code}/file`, { query: { lang } })
