import { api } from "./client.ts"

/** Patients > Merge two patient files (PAT-12): shapes and calls of /api/patients/merge-preview, /api/patients/merge and /api/patients/merge/{id}/undo (docs/api/patients-merge.md in the API repo). */

export type ApiMergeFile = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  gender: "male" | "female"
  nationality: string | null
  birth_date: string | null
  /** null when the birth date is missing. */
  age: number | null
  mobile: string
  whatsapp: string | null
  id_type: string | null
  id_number: string | null
  city: string | null
  district: string | null
  street: string | null
  postal_code: string | null
  payment_type: "insurance" | "self_pay"
  insurance: { insurer: string; class: string; policy_no: string; expiry: string | null } | null
  guardian: { name: string; relation: string | null; mobile: string | null; id_number: string | null } | null
  tags: string[]
  banned: boolean
  archived: boolean
  /** Visits of the file (voided check-ins left out). */
  visits: number
  /** null until Billing and the documents exist: the page says "Not available yet". */
  invoices: number | null
  files: number | null
}

export type ApiMergeWarning = "kept_banned" | "kept_archived"

export type ApiMergePreview = {
  kept: ApiMergeFile
  closed: ApiMergeFile
  warnings: ApiMergeWarning[]
  undo_hours: number
}

export type ApiMergeRow = "name" | "mobile" | "nationalId" | "birth" | "address" | "insurance" | "guardian"

export type MergeInput = { a: number; b: number; picks: Partial<Record<ApiMergeRow, "keep" | "drop">>; acknowledge: boolean }

export type ApiMerged = {
  id: number
  kept_id: number
  closed_id: number
  merged_at: string
  undo_until: string
  undone_at: string | null
  moved: Record<string, number>
}

export const previewPatientMerge = (a: number, b: number, signal?: AbortSignal) =>
  api.get<{ data: ApiMergePreview }>("/api/patients/merge-preview", { query: { a, b }, signal })

export const mergePatients = (input: MergeInput) => api.post<{ data: ApiMerged }>("/api/patients/merge", input)

export const undoPatientMerge = (id: number) => api.post<{ data: ApiMerged }>(`/api/patients/merge/${id}/undo`, {})
