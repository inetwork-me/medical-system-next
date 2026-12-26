import { api } from "./client.ts"

/** Reports > Official returns (REP-10) and one return (REP-11): shapes and calls of /api/reports/returns (docs/api/reports-returns.md in the API repo). */
export type ApiReturnAuthority = "MOH" | "HESN" | "CCHI" | "ZATCA"
export type ApiReturnStatus = "collecting" | "draft" | "ready" | "submitted"
/** Saudi days; the code reads 2026-W47, 2026-11 or 2026-Q4. */
export type ApiReturnPeriod = { kind: "week" | "month" | "quarter"; code: string; from: string; to: string }

/** One row of the list. */
export type ApiOfficialReturn = {
  id: number
  authority: ApiReturnAuthority
  /** Null: the return covers every branch of the group. */
  branch: { id: number; name: { en: string; ar: string } } | null
  period: ApiReturnPeriod
  due_date: string
  status: ApiReturnStatus
  warnings: number
  /** HESN only. */
  cases: number | null
  /** UTC. */
  submitted_at: string | null
  /** What the authority answered with; null until its connection exists. */
  reference: string | null
  /** The return is ready and the user is its named signer. */
  can_sign: boolean
}

/** A warning. `id` is what its note is saved under. */
export type ApiReturnCheck = {
  id: string
  rule: "nationality" | "id" | "change"
  /** The figure that changed sharply (rule `change`). */
  section: string | null
  /** Visits with something missing. */
  count: number | null
  change_pct: number | null
  note: string | null
  /** Whether the user can open these visits: null without the permission, `other_branch` when the session is in another branch. */
  fix: "open" | "other_branch" | null
}
/** A line of "What goes in"; `value` is null while the figure has no source. */
export type ApiReturnSection = { key: string; unit: "count" | "pct" | "sar"; value: number | null; change_pct: number | null; flagged: boolean }
export type ApiReturnPast = { id: number; period: ApiReturnPeriod; submitted_at: string | null; reference: string | null }

/** One return (REP-11). */
export type ApiReturnPage = {
  id: number
  authority: ApiReturnAuthority
  branch: ApiOfficialReturn["branch"]
  period: ApiReturnPeriod
  previous_period: ApiReturnPeriod
  due_date: string
  status: ApiReturnStatus
  collected_at: string | null
  checks: ApiReturnCheck[]
  sections: ApiReturnSection[]
  submitted: { at: string | null; reference: string | null } | null
  past: ApiReturnPast[]
}

export type ApiOfficialReturnsPage = { data: ApiOfficialReturn[]; meta: { page: number; per_page: number; last_page: number; total: number } }
export type ApiReturnFile = { status: "queued" | "ready" | "failed"; file_name: string | null; url: string | null }

export const listOfficialReturns = (page: number, signal?: AbortSignal) => api.get<ApiOfficialReturnsPage>("/api/reports/returns", { query: { page }, signal })
export const getOfficialReturn = (id: number, signal?: AbortSignal) => api.get<{ data: ApiReturnPage }>(`/api/reports/returns/${id}`, { signal })
export const saveReturnNote = (id: number, check: string, note: string) => api.put<{ data: { id: string; note: string } }>(`/api/reports/returns/${id}/checks/${encodeURIComponent(check)}/note`, { note })
/** Asks for the PDF: queued at first, ready with its link once the queue made it. */
export const getReturnFile = (id: number, lang: "en" | "ar") => api.get<{ data: ApiReturnFile }>(`/api/reports/returns/${id}/download`, { query: { lang } })
export const downloadReturnFile = (url: string) => api.blob(url)
