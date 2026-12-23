import { api } from "./client.ts"
import type { ApiClaimStatus } from "./billing-invoice.ts"
import type { ApiExportPeriod } from "./billing-invoices.ts"

/** Billing > Claims (BIL-05): the figures, the list and the export of the session branch's claims (docs/api/billing-claims.md in the API repo). */

export const CLAIM_FILTERS = ["all", "toFix", "ready", "review", "paid"] as const
export type ApiClaimFilter = (typeof CLAIM_FILTERS)[number]

export type ApiClaimsSummary = {
  /** YYYY-MM in Riyadh. */
  month: string
  updated_at: string
  ready: { count: number; amount: number }
  /** `answer_days` is null when no claim was answered in the last 90 days. */
  review: { count: number; amount: number; answer_days: number | null }
  /** `pct` is null when no claim was answered this month. */
  rejected: { count: number; pct: number | null }
  paid: { amount: number; insurers: number }
  to_fix: number
}

export type ApiClaimRow = {
  id: number
  no: string
  created_at: string
  invoice_no: string | null
  patient: { mrn: string | null; name_en: string | null; name_ar: string | null }
  insurer: { key: string; name_en: string; name_ar: string; short_en: string; short_ar: string }
  amount: number
  approved_amount: number | null
  status: ApiClaimStatus
  reason: { code: string; en: string | null; ar: string | null } | null
  preauth_requested_at: string | null
  submitted_at: string | null
  answered_at: string | null
  paid_at: string | null
}

export type ApiClaimList = { data: ApiClaimRow[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiClaimQuery = { filter: ApiClaimFilter; q: string; page: number }

export const getBillingClaimsSummary = (signal?: AbortSignal) => api.get<{ data: ApiClaimsSummary }>("/api/billing/claims/summary", { signal })

export const listBillingClaims = (view: ApiClaimQuery, signal?: AbortSignal) =>
  api.get<ApiClaimList>("/api/billing/claims", { query: { filter: view.filter === "all" ? undefined : view.filter, q: view.q || undefined, page: view.page }, signal })

export type ExportClaimsInput = { period: ApiExportPeriod; only_filter: boolean; filter: ApiClaimFilter; q: string; names: boolean; locale: "en" | "ar" }

/** The CSV of the claims of a period. The server logs who asked, the period, the rows and whether names went out. */
export const exportBillingClaims = (input: ExportClaimsInput) =>
  api.postBlob("/api/billing/claims/exports", { format: "csv", ...input, q: input.q || null, filter: input.filter === "all" ? null : input.filter })
