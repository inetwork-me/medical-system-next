import { api } from "./client.ts"
import type { ApiTreasuryKind, ApiTreasuryPerson } from "./treasury-shifts.ts"

/** Treasury > Vouchers (TRY-04): shapes and calls of /api/treasury/vouchers (docs/api/treasury-vouchers.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryVoucherFilter = "all" | "receipts" | "payments" | "to_approve" | "rejected"
export type ApiTreasuryVoucherType = "payment" | "receipt"
export type ApiTreasuryVoucherStatus = "to_approve" | "paid" | "done" | "rejected"
/** The roles of Approval limits, and the admin when no role covers the amount. */
export type ApiTreasuryApproverRole = "cashier" | "treasurer" | "branch_manager" | "finance" | "admin"

/** Times are Asia/Riyadh with the offset. `can_decide` is worked out by the server for the person who reads. */
export type ApiTreasuryVoucher = {
  id: number
  no: string
  type: ApiTreasuryVoucherType
  amount: number
  reason: string
  party: string
  category: ApiTreasuryPerson
  treasury: ApiTreasuryPerson & { kind: ApiTreasuryKind }
  file_name: string | null
  status: ApiTreasuryVoucherStatus
  /** `over` is the highest limit of the roles below, null when none of them has one. */
  waits_for: { role: ApiTreasuryApproverRole; over: number | null } | null
  can_decide: boolean
  asked_by: ApiTreasuryPerson | null
  asked_at: string
  asked_today: boolean
  decided_by: ApiTreasuryPerson | null
  decided_at: string | null
  decision_note: string | null
}

/** Who approves a payment, lowest role first; `limit` null is no limit. */
export type ApiTreasuryApprover = { role: ApiTreasuryApproverRole; limit: number | null }

export type ApiTreasuryVouchersMeta = {
  page: number
  per_page: number
  total: number
  last_page: number
  approvers: ApiTreasuryApprover[]
  counts: Record<ApiTreasuryVoucherFilter, number>
  tiles: {
    received: { amount: number; count: number }
    paid: { amount: number; count: number }
    to_approve: { count: number; amount: number; oldest_hours: number | null }
    rejected: { count: number; amount: number; last_reason: string | null }
  }
}
export type ApiTreasuryVoucherList = { data: ApiTreasuryVoucher[]; meta: ApiTreasuryVouchersMeta }
export type ApiTreasuryVoucherQuery = { filter: ApiTreasuryVoucherFilter; treasury: number | null; q: string }

/** `save_key` is one UUID per save, so the same save sent again answers with the voucher it made. */
export type ApiTreasuryVoucherInput = {
  type: ApiTreasuryVoucherType
  amount: number
  treasury_id: number
  category_id: number
  reason: string
  party: string
  save_key: string
}

const query = (v: ApiTreasuryVoucherQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const listTreasuryVouchers = (view: ApiTreasuryVoucherQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiTreasuryVoucherList>("/api/treasury/vouchers", { query: { ...query(view), page }, signal })
export const getTreasuryVoucher = (id: number, signal?: AbortSignal) => api.get<{ data: ApiTreasuryVoucher }>(`/api/treasury/vouchers/${id}`, { signal })
export function createTreasuryVoucher(input: ApiTreasuryVoucherInput, file: File | null) {
  const body = new FormData()
  for (const [key, value] of Object.entries(input)) body.append(key, String(value))
  if (file) body.append("file", file)
  return api.post<{ data: ApiTreasuryVoucher }>("/api/treasury/vouchers", body)
}
export const approveTreasuryVoucher = (id: number, note: string | null) => api.post<{ data: ApiTreasuryVoucher }>(`/api/treasury/vouchers/${id}/approve`, { note })
export const rejectTreasuryVoucher = (id: number, note: string) => api.post<{ data: ApiTreasuryVoucher }>(`/api/treasury/vouchers/${id}/reject`, { note })
export const downloadTreasuryVoucherFile = (id: number) => api.blob(`/api/treasury/vouchers/${id}/file`)
export const exportTreasuryVouchers = (view: ApiTreasuryVoucherQuery, locale: "en" | "ar") => api.blob("/api/treasury/vouchers/export", { query: { ...query(view), locale } })
