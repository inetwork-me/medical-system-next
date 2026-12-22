import { api } from "./client.ts"

/** Records > Documents list (REC-09): shapes and call of the list (docs/api/records-documents-list.md in the API repo). */

export type ApiDocKindFilter = "all" | "prescription" | "sick_leave" | "report" | "referral"
export const DOC_KIND_FILTERS: ApiDocKindFilter[] = ["all", "prescription", "sick_leave", "report", "referral"]

export type ApiDocKind = "prescription" | "sick_leave" | "report" | "referral" | "discharge"
export type ApiDocStatus = "draft" | "issued" | "sent" | "waiting" | "expired"

export type ApiDocumentRow = {
  no: string
  kind: ApiDocKind
  status: ApiDocStatus
  /** A UTC instant; `day` and `time` are the Asia/Riyadh day and clock. */
  at: string
  day: string
  time: string
  details: { en: string; ar: string }
  /** Set for a prescription: its page opens by visit number and document number. */
  visit_number: string | null
  mine: boolean
  patient: { id: number; mrn: string; name_en: string; name_ar: string; restricted: "vip" | null } | null
  doctor: { name_en: string; name_ar: string } | null
}

/** The numbers on the filters: they follow what the signed-in user may see, not the search. */
export type ApiDocumentCounts = { all: number; prescription: number; sick_leave: number; report: number; referral: number }

export type ApiDocumentList = {
  data: ApiDocumentRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiDocumentCounts }
}

export type ApiDocumentQuery = { kind: ApiDocKindFilter; q: string }

export const listDocuments = (view: ApiDocumentQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiDocumentList>("/api/records/documents", { query: { kind: view.kind, q: view.q || undefined, page, per_page: perPage }, signal })
