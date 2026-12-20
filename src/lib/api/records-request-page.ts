import { api } from "./client.ts"
import type { ApiRequestRow } from "./records-requests.ts"

/** The page of one request (REC-12): the list row's fields and what the page adds. */
export type ApiRequestStepKey = "received" | "identity" | "consent" | "prepared" | "review" | "released"
export const MARKABLE_STEPS = ["identity", "consent", "prepared", "review"] as const
export type ApiMarkableStep = (typeof MARKABLE_STEPS)[number]
export type ApiCopyPart = "notes" | "labs" | "prescriptions" | "imaging" | "mental"
export const COPY_PARTS: ApiCopyPart[] = ["notes", "labs", "prescriptions", "imaging", "mental"]
export type ApiPaperKind = "id" | "guardian" | "letter" | "court" | "copy" | "consent"
export type ApiConsentBy = "patient" | "guardian" | "court"
export type ApiPerson = { name_en: string; name_ar: string }

export type ApiRequestStepDone = { step: ApiRequestStepKey; at: string; by: ApiPerson | null; detail: string | null }
export type ApiRequestPartRow = { part: ApiCopyPart; pages: number | null; visits: number | null; consent_covers: boolean; included: boolean }
export type ApiRequestPaper = { id: number; kind: ApiPaperKind; name: string | null; mime: string | null; size: number | null; added_at: string }
export type ApiRequestActivity = { at: string; kind: ApiRequestStepKey | "copy"; by: ApiPerson | null; meta: { by?: ApiConsentBy; pages?: number; via?: string; from?: string; parts?: number } | null }

export type ApiRequestPage = ApiRequestRow & {
  received_at: string
  period_from: string | null
  period_to: string
  rejected_reason: string | null
  released: { at: string; via: "link" | "printed" | "email" } | null
  steps: ApiRequestStepDone[]
  part_rows: ApiRequestPartRow[]
  papers: ApiRequestPaper[]
  activity: ApiRequestActivity[]
}

const base = (number: string) => `/api/records/requests/${encodeURIComponent(number)}`

export const getRequestPage = (number: string, signal?: AbortSignal) => api.get<{ data: ApiRequestPage }>(base(number), { signal })
export const markRequestStep = (number: string, step: ApiMarkableStep) => api.post<{ data: ApiRequestPage }>(`${base(number)}/steps/${step}`)
export const setRequestCopy = (number: string, parts: ApiCopyPart[]) => api.put<{ data: ApiRequestPage }>(`${base(number)}/copy`, { parts })
export const recordRequestExport = (number: string) => api.post<{ data: { recorded: boolean } }>(`${base(number)}/export`)
export const getRequestPaper = (number: string, paper: number) => api.blob(`${base(number)}/papers/${paper}`)
