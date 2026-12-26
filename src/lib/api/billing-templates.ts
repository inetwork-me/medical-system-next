import { api } from "./client.ts"

/** Billing > Contract templates (BIL-11) and their editor (BIL-12): the templates of the hospital group and their versions (docs/api/billing-templates.md in the API repo). */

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

export type ApiContractTemplateClause = {
  key: string
  title: { en: string; ar: string }
  text: { en: string; ar: string }
  locked: boolean
  /** Added since the draft was started. */
  is_new: boolean
  show_changes: boolean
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
  clauses: ApiContractTemplateClause[]
  /** The version a draft was copied from; null for a first draft. */
  based_on: number | null
  /** ISO time of the last save; null when it was never saved. */
  saved_at: string | null
  /** The placeholders the editor offers for this type. */
  blanks: string[]
  /** The clauses of `based_on`; empty unless this is a draft. */
  base_clauses: ApiContractTemplateClause[]
  /** For a draft: the published version it would replace, the contracts made from it and the contract drafts on it. */
  current: { version: number; signed: number; drafts: number } | null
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

export type ContractTemplateClauseInput = Omit<ApiContractTemplateClause, "is_new">

/** Save a draft: `clauses` is the whole list, in paper order. 409 when the version is no longer a draft. */
export const saveContractTemplateVersion = (id: number, version: number, clauses: ContractTemplateClauseInput[]) =>
  api.put<{ data: ApiContractTemplateVersion }>(`/api/billing/templates/${id}/versions/${version}`, { clauses })

/** Publish a draft, with the unsaved clauses when there are any. The same publish sent again answers the same version. */
export const publishContractTemplateVersion = (id: number, version: number, input: { email: boolean; clauses: ContractTemplateClauseInput[] | null }) =>
  api.post<{ data: ApiContractTemplateVersion }>(`/api/billing/templates/${id}/versions/${version}/publish`, input)

type ClauseTexts = { key: string; title: { en: string; ar: string }; text: { en: string; ar: string } }

export type ApiContractClauseLibrary = {
  /** Add clauses: the same for every type. */
  library: (ClauseTexts & { summary: { en: string; ar: string } })[]
  /** New contract's checklist for the type; `on` is ticked at first. */
  optional: (ClauseTexts & { on: boolean })[]
}

export const getContractClauseLibrary = (kind: ApiContractTemplateKind, signal?: AbortSignal) =>
  api.get<{ data: ApiContractClauseLibrary }>("/api/billing/lookups/clause-library", { query: { kind }, signal })
