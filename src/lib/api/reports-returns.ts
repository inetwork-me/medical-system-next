import { api } from "./client.ts"

/** Reports > Official returns (REP-10): shapes and calls of /api/reports/returns (docs/api/reports-returns.md in the API repo). */
export type ApiReturnAuthority = "MOH" | "HESN" | "CCHI" | "ZATCA"
export type ApiReturnStatus = "collecting" | "draft" | "ready" | "submitted"

/** One row of the list. */
export type ApiOfficialReturn = {
  id: number
  authority: ApiReturnAuthority
  /** Null: the return covers every branch of the group. */
  branch: { id: number; name: { en: string; ar: string } } | null
  /** Saudi days; the code reads 2026-W47, 2026-11 or 2026-Q4. */
  period: { kind: "week" | "month" | "quarter"; code: string; from: string; to: string }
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

export type ApiOfficialReturnsPage = { data: ApiOfficialReturn[]; meta: { page: number; per_page: number; last_page: number; total: number } }
export type ApiReturnFile = { status: "queued" | "ready" | "failed"; file_name: string | null; url: string | null }

export const listOfficialReturns = (page: number, signal?: AbortSignal) => api.get<ApiOfficialReturnsPage>("/api/reports/returns", { query: { page }, signal })
/** Asks for the PDF: queued at first, ready with its link once the queue made it. */
export const getReturnFile = (id: number, lang: "en" | "ar") => api.get<{ data: ApiReturnFile }>(`/api/reports/returns/${id}/download`, { query: { lang } })
export const downloadReturnFile = (url: string) => api.blob(url)
