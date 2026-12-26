import { api } from "./client.ts"
import type { ApiExportPeriod } from "./billing-invoices.ts"

/** Billing > Contracts (BIL-08): the group's contracts and their export (docs/api/billing-contracts.md in the API repo). */

export const CONTRACT_FILTERS = ["all", "staff", "partner", "insurer", "toSign"] as const
export type ApiContractFilter = (typeof CONTRACT_FILTERS)[number]

export type ApiContractRow = {
  no: string
  kind: "staff" | "partner" | "insurer"
  party: { initials: string; name: { en: string; ar: string }; role: { en: string; ar: string } }
  /** First and last day, YYYY-MM-DD. */
  start: string
  end: string
  /** Signatures done, of how many. */
  signed: number
  signers: number
  /** As the signed-in user sees it: `awaitingYou` when the next signature is theirs. */
  status: "awaitingYou" | "awaitingThem" | "draft" | "ending" | "signed" | "ended"
  /** Days to the last day; only for `ending`. */
  days_left: number | null
}

/** The counts follow neither the filter nor the search. */
export type ApiContractList = { data: ApiContractRow[]; meta: { page: number; per_page: number; total: number; last_page: number; counts: Record<ApiContractFilter, number> } }

export type ApiContractQuery = { filter: ApiContractFilter; q: string; page: number; perPage: number }

export const listBillingContracts = (view: ApiContractQuery, signal?: AbortSignal) =>
  api.get<ApiContractList>("/api/billing/contracts", { query: { filter: view.filter, q: view.q, page: view.page, per_page: view.perPage }, signal })

export type ExportContractsInput = { period: ApiExportPeriod; only_filter: boolean; filter: ApiContractFilter; q: string; locale: "en" | "ar" }

/** The CSV of the contracts whose term touches a period. The server logs who asked, the period and the rows. */
export const exportBillingContracts = (input: ExportContractsInput) =>
  api.postBlob("/api/billing/contracts/exports", { format: "csv", ...input, q: input.q || null, filter: input.filter === "all" ? null : input.filter })
