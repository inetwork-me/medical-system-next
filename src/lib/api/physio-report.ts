import { api } from "./client.ts"
import type { ApiPhysioMeasureGroup, ApiPhysioMeasureRow, ApiPhysioMeasureSide } from "./physio-plan.ts"
import type { ApiPhysioName } from "./physio-today.ts"
import type { ApiAddendumReason } from "./records-note.ts"

/** Physiotherapy > Plan of care > Progress report (PHY-11): docs/api/physiotherapy-plan-report.md in the API repo. */

export type ApiPhysioReportLanguage = "both" | "ar" | "en"
/** Who a report went to: the referring doctor's inbox, or printed copies for the patient. */
export type ApiPhysioReportChannel = "doctor" | "printed"

export type ApiPhysioReportRow = ApiPhysioName & {
  side: ApiPhysioMeasureSide | null
  unit: string | null
  now: number
  start: number
  goal: number | null
  trend: ApiPhysioMeasureRow["trend"]
}

export type ApiPhysioReport = {
  /** Null until the draft is saved for the first time; its version is 0 then. */
  id: number | null
  no: string | null
  version: number
  /** Of the measures on the screen, for signing exactly these. Null once signed. */
  fingerprint: string | null
  session: number
  of: number
  assessed_at: string | null
  groups: { group: ApiPhysioMeasureGroup; rows: ApiPhysioReportRow[] }[]
  /** Tests that have no result yet. */
  planned: (ApiPhysioName & { type_id: number })[]
  /** The last measure is not older than 7 days. */
  fresh: boolean
  summary: string | null
  more_sessions: number | null
  per_week: number | null
  note: string | null
  signed_at: string | null
  signed_by: ApiPhysioName | null
  addenda: { id: number; reason: ApiAddendumReason; text: string; signed_at: string; signed_by: ApiPhysioName | null }[]
  sent: ApiPhysioReportChannel[]
}

export type ApiPhysioReportPage = {
  state: "none" | "draft" | "signed"
  report: ApiPhysioReport | null
  older: { no: string; at_session: number; signed_at: string }[]
  letterhead: { name_en: string; name_ar: string; cr: string; moh: string }
  branch: { name_en: string; name_ar: string; city: string | null; phone: string | null; address_en: string | null; address_ar: string | null } | null
  /** The referring doctor has a user account, and with it an inbox. */
  doctor_inbox: boolean
  pin_required: boolean
  can: { write: boolean; sign: boolean; send: boolean; download: boolean; addendum: boolean }
}

/** The language of the screen: the PDF in the patient's file is made in it. */
export type ApiPhysioReportLocale = "en" | "ar"
export type ApiPhysioReportDraft = { version: number; summary: string | null; more_sessions: number | null; per_week: number | null }
export type ApiPhysioReportSend = { request_key: string; channels: ApiPhysioReportChannel[]; language?: ApiPhysioReportLanguage }
export type ApiPhysioReportSign = ApiPhysioReportSend & { version: number; fingerprint: string; pin?: string; note?: string; locale: ApiPhysioReportLocale }

type Answer = { data: ApiPhysioReportPage }
const plans = (no: string) => `/api/physiotherapy/plans/${encodeURIComponent(no)}/reports`
const reports = (id: number) => `/api/physiotherapy/reports/${id}`

/** The draft or the last signed report of a plan; with `report`, that signed one. */
export const getPhysioReport = (plan: string, report: string | null, signal?: AbortSignal) => api.get<Answer>(plans(plan), { query: { report: report ?? undefined }, signal })
export const savePhysioReport = (plan: string, body: ApiPhysioReportDraft) => api.put<Answer>(`${plans(plan)}/draft`, body)
export const signPhysioReport = (id: number, body: ApiPhysioReportSign) => api.post<Answer>(`${reports(id)}/sign`, body)
export const addPhysioReportAddendum = (id: number, body: { reason: ApiAddendumReason; text: string; locale: ApiPhysioReportLocale }) => api.post<Answer>(`${reports(id)}/addenda`, body)
export const sendPhysioReport = (id: number, body: ApiPhysioReportSend) => api.post<Answer>(`${reports(id)}/send`, body)
/** Before a PDF is made: the audit entry of the copy that leaves the system. */
export const recordPhysioReportCopy = (id: number, language: ApiPhysioReportLanguage) => api.post<Answer>(`${reports(id)}/downloaded`, { kind: "download", language })
