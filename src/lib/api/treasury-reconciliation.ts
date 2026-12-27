import { api } from "./client.ts"
import type { ApiTreasuryKind, ApiTreasuryName, ApiTreasuryPerson } from "./treasury-shifts.ts"

/** Treasury > Reconciliation (TRY-07): shapes and calls of /api/treasury/reconciliation (docs/api/treasury-reconciliation.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryReconFilter = "all" | "diffs" | "matched"
/** null: nobody typed the bank's figures yet, so the row is neither matched nor a difference. */
export type ApiTreasuryReconStatus = "open" | "matched" | "asked_bank" | "explained"
export type ApiTreasuryReconReason = "declined" | "charged_twice" | "ask_bank"
export type ApiTreasuryReconSum = { total: number; count: number }

/** A card machine, the transfers or the card payments without a machine, for one day (Asia/Riyadh). */
export type ApiTreasuryRecon = {
  id: number | null
  /** `terminal-<id>`, `transfer` or `no-machine`. */
  source: string
  machine: (ApiTreasuryName & { id: number; code: string; kind: "mada" | "cards" | null; tid: string | null }) | null
  treasury: (ApiTreasuryName & { id: number; kind: ApiTreasuryKind }) | null
  day: string
  today: boolean
  system: ApiTreasuryReconSum
  bank: ApiTreasuryReconSum | null
  /** Bank minus system. An explained row keeps the difference it was explained for. */
  difference: number | null
  status: ApiTreasuryReconStatus | null
  reason: ApiTreasuryReconReason | null
  /** The one payment that explains the difference; `invoice_no` only for a person who may open invoices. */
  missing: { amount: number; paid_at: string; approval_code: string | null; invoice_no: string | null } | null
  entered_by: ApiTreasuryPerson | null
  entered_at: string | null
  explained_by: ApiTreasuryPerson | null
  explained_at: string | null
}

export type ApiTreasuryReconMeta = {
  counts: Record<ApiTreasuryReconFilter, number>
  tiles: {
    machines: { count: number; mada: number; cards: number }
    matched: { count: number; amount: number }
    differences: { count: number; amount: number; first: ApiTreasuryRecon | null }
  }
  last_match_at: string | null
}
export type ApiTreasuryReconList = { data: ApiTreasuryRecon[]; meta: ApiTreasuryReconMeta }
export type ApiTreasuryReconQuery = { filter: ApiTreasuryReconFilter; treasury: number | null; q: string }
/** What a save did to the row. */
export type ApiTreasuryReconSaved = Pick<ApiTreasuryRecon, "source" | "day" | "status" | "reason"> & { id: number; difference: number }
export type ApiTreasuryReconMatched = { checked: number; matched: number; differences: number; at: string | null }

const query = (v: ApiTreasuryReconQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const listTreasuryReconciliation = (view: ApiTreasuryReconQuery, signal?: AbortSignal) => api.get<ApiTreasuryReconList>("/api/treasury/reconciliation", { query: query(view), signal })
/** The bank's figures of one source for one day; the total goes out in riyals. */
export const enterTreasuryBankTotal = (source: string, day: string, bank: ApiTreasuryReconSum) =>
  api.put<{ data: ApiTreasuryReconSaved }>(`/api/treasury/reconciliation/${source}/bank-total`, { total: bank.total / 100, count: bank.count, day })
export const matchTreasuryReconciliation = () => api.post<{ data: ApiTreasuryReconMatched }>("/api/treasury/reconciliation/match")
/** `difference` is the one on the screen, so a change since then is noticed. */
export const explainTreasuryDifference = (id: number, reason: ApiTreasuryReconReason, difference: number) =>
  api.post<{ data: ApiTreasuryReconSaved }>(`/api/treasury/reconciliation/${id}/explain`, { reason, difference })
export const exportTreasuryReconciliation = (view: ApiTreasuryReconQuery, locale: "en" | "ar") => api.blob("/api/treasury/reconciliation/export", { query: { ...query(view), locale } })
