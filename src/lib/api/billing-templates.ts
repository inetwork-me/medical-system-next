import { api } from "./client.ts"

/** Billing > Contract templates (BIL-11): the templates of the hospital group and their versions (docs/api/billing-templates.md in the API repo). */

export type ApiContractTemplateKind = "staff" | "partner" | "insurer"
export type ApiContractTemplateFilter = "all" | ApiContractTemplateKind

/** One published or draft version of a template. */
export type ApiContractTemplateRow = {
  /** The template; a draft and its published version share it. */
  id: number
  version: number
  kind: ApiContractTemplateKind
  name: { en: string; ar: string }
  status: "published" | "draft"
  clauses: number
  /** Contracts made from this version. */
  used: number
  /** YYYY-MM-DD: the day it was published, or the day the draft started. */
  at: string
  /** Null when the account is gone. */
  by: string | null
}

export type ApiContractTemplateList = {
  data: ApiContractTemplateRow[]
  /** `counts` ignore the search and the type. */
  meta: { page: number; per_page: number; total: number; last_page: number; counts: Record<ApiContractTemplateFilter, number> }
}

export type ApiContractTemplateVersionLine = {
  version: number
  status: "published" | "draft" | "archived"
  /** The day it was published, started or replaced. */
  at: string
  by: string | null
  /** Contracts signed on it. */
  signed_on: number
}

export type ApiContractTemplateVersion = {
  id: number
  version: number
  kind: ApiContractTemplateKind
  name: { en: string; ar: string }
  status: "published" | "draft" | "archived"
  at: string
  languages: "both" | "ar" | "en"
  first_signer: "party" | "center"
  used: number
  placeholders: string[]
  /** In paper order. */
  clauses: { key: string; title: { en: string; ar: string }; text: { en: string; ar: string }; locked: boolean }[]
  /** Newest first. */
  versions: ApiContractTemplateVersionLine[]
}

export type CreateContractTemplateInput = { name: string; kind: ApiContractTemplateKind; languages: "both" | "ar"; /** A template of the same type to copy; null starts blank. */ from: number | null }

type Made = { id: number; version: number; name: { en: string; ar: string } }

export const listContractTemplates = (view: { kind: ApiContractTemplateFilter; q: string; page: number }, signal?: AbortSignal) =>
  api.get<ApiContractTemplateList>("/api/billing/templates", { query: { kind: view.kind === "all" ? undefined : view.kind, q: view.q || undefined, page: view.page }, signal })

export const getContractTemplateVersion = (id: number, version: number, signal?: AbortSignal) =>
  api.get<{ data: ApiContractTemplateVersion }>(`/api/billing/templates/${id}/versions/${version}`, { signal })

export const createContractTemplate = (input: CreateContractTemplateInput) => api.post<{ data: Made }>("/api/billing/templates", input)

/** The next draft version, or the draft that exists already (`created: false`). */
export const createContractTemplateVersion = (id: number) => api.post<{ data: { id: number; version: number; created: boolean } }>(`/api/billing/templates/${id}/versions`)

export const duplicateContractTemplate = (id: number) => api.post<{ data: Made }>(`/api/billing/templates/${id}/duplicate`)
