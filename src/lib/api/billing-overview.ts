import { api } from "./client.ts"
import type { ApiRefundMethod } from "./billing-credit-note.ts"

/** Billing > Overview (BIL-13): the whole page in one answer (docs/api/billing-overview.md in the API repo). */

type Two = { en: string | null; ar: string | null }

export type ApiOverviewParty = { initials: string; name: { en: string; ar: string }; role: { en: string; ar: string } }
export type ApiOverviewUnpaid = { amount: number; count: number; over_30: number }

export type ApiOverviewMoney = {
  collected_today: number
  /** Against the same weekday of last week; null when nothing came in then. */
  vs_last_week_pct: number | null
  unpaid: ApiOverviewUnpaid
  /** The count of the Invoices tab: unpaid invoices issued this month. */
  unpaid_month: number
  /** The last 9 working days and today, oldest first. */
  days: { date: string; patients: number; insurers: number }[]
  total: number
  change_pct: number | null
  /** `patients` and `other` have no name. */
  month: { from: string; to: string; total: number; payers: { key: string; name: { en: string; ar: string } | null; amount: number }[] }
}

export type ApiOverviewRenewal = { no: string; kind: "staff" | "partner" | "insurer"; party: ApiOverviewParty; end: string; days_left: number }

export type ApiOverviewContracts = {
  total: number
  active: number
  to_sign: number
  ending: number
  drafts: number
  /** Waiting for the signature of the signed-in user. */
  for_you: number
  ending_days: number
  renewals: ApiOverviewRenewal[]
}

type ContractItem = { no: string; contract: "staff" | "partner" | "insurer"; locum: boolean; party: ApiOverviewParty; party_signed_on: string | null }

export type ApiAttentionItem =
  | { kind: "refund"; no: string; patient: Two; amount: number; method: ApiRefundMethod | null; asked_by: string | null; asked_at: string }
  | { kind: "rejected"; no: string; patient: Two; insurer: Two; reason: Two | null; amount: number }
  | ({ kind: "sign" } & ContractItem)
  | { kind: "ending"; id: number; insurer: Two; end: string; days_left: number }
  | ({ kind: "unpaid" } & ApiOverviewUnpaid)
  | ({ kind: "them" } & ContractItem)

export type ApiOverviewPart = "money" | "claims" | "contracts" | "attention"

/** A part the session may not see, or whose tab is off for the branch, is null; `failed` names the parts that could not be read. */
export type ApiBillingOverview = {
  as_of: string
  today: string
  money: ApiOverviewMoney | null
  claims: { review: { count: number; amount: number; answer_days: number | null }; to_fix: number } | null
  contracts: ApiOverviewContracts | null
  attention: { total: number; items: ApiAttentionItem[] } | null
  failed: ApiOverviewPart[]
}

export const getBillingOverview = (signal?: AbortSignal) => api.get<{ data: ApiBillingOverview }>("/api/billing/overview", { signal })
