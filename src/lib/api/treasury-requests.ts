import { api } from "./client.ts"
import type { ApiInvoice, ApiPayMethod } from "./billing-invoice.ts"
import type { ApiTreasuryPerson } from "./treasury-shifts.ts"
import type { ApiTreasuryApproverRole } from "./treasury-vouchers.ts"

/** Treasury > Requests (TRY-03): shapes and calls of /api/treasury/requests (docs/api/treasury-requests.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryRequestFilter = "all" | "discounts" | "cancellations" | "reprints" | "done"
export type ApiTreasuryRequestType = "discount" | "cancel_receipt" | "reprint"
export type ApiTreasuryRequestStatus = "waiting" | "approved" | "rejected" | "logged"
/** `wrong_customer` and `wrong_items` are for the receipt of a counter sale (SAL-01). */
export type ApiTreasuryCancelReason = "wrong_patient" | "paid_twice" | "wrong_amount" | "wrong_customer" | "wrong_items"
export type ApiTreasuryReprintReason = "patient" | "lost" | "insurer"

/** Times are Asia/Riyadh with the offset. `can_review` is worked out by the server for the person who reads. */
export type ApiTreasuryRequest = {
  id: number
  no: string
  type: ApiTreasuryRequestType
  status: ApiTreasuryRequestStatus
  /** `share` is what the patient paid of the invoice when it was asked. */
  /** `id` is null and `no` is the number of the sale for a discount on a counter sale that is not paid yet (SAL-01), or on the quote of a business account (SAL-07). */
  invoice: { id: number | null; no: string; share: number }
  /** The counter sale it is about. */
  sale_no: string | null
  receipt: { no: string; method: ApiPayMethod } | null
  /** `id` is null for a walk-in customer of the pharmacy (PHA-04). */
  patient: { id: number | null; name_en: string; name_ar: string }
  amount: number
  percent: number | null
  /** The discount was asked for as a percent. */
  by_percent: boolean
  /** The person's own words for a discount, one of the fixed reasons for the others. */
  reason: string
  details: string | null
  copy_no: number | null
  /** The cash of a cancelled receipt goes back to the patient, out of the drawer. */
  cash_returned: boolean
  waits_for: ApiTreasuryApproverRole | null
  can_review: boolean
  asked_by: ApiTreasuryPerson | null
  asked_at: string
  asked_today: boolean
  decided_by: ApiTreasuryPerson | null
  decided_at: string | null
  decision_note: string | null
}

/** One request with the amounts of its invoice now, and what this person can do with it. `limit` null is no limit. */
export type ApiTreasuryRequestDetail = ApiTreasuryRequest & {
  now: { share: number; left: number; amount: number; percent: number | null }
  /** The invoice moved since it was asked. */
  changed: boolean
  can: "approve" | "send_on" | null
  limit: number | null
  next_role: ApiTreasuryApproverRole | null
}

export type ApiTreasuryRequestsMeta = {
  page: number
  per_page: number
  total: number
  last_page: number
  counts: { waiting: number; discounts: number; cancellations: number }
  tiles: {
    discounts: { count: number; amount: number; oldest_hours: number | null }
    cancellations: { count: number; amount: number; reasons: ApiTreasuryCancelReason[] }
    reprints: number
    done: { count: number; rejected: number; by: ApiTreasuryPerson[] }
  }
}
export type ApiTreasuryRequestList = { data: ApiTreasuryRequest[]; meta: ApiTreasuryRequestsMeta }
export type ApiTreasuryRequestQuery = { filter: ApiTreasuryRequestFilter; treasury: number | null; q: string }

/** Asked on the invoice page: a percent or an amount in halalas for a discount, the payment for the others. */
export type ApiTreasuryRequestInput = {
  type: ApiTreasuryRequestType
  percent?: number
  amount?: number
  payment_id?: number
  reason: string
  details?: string | null
  /** A cancelled cash payment: the cash was given back, so it leaves the drawer. */
  cash_returned?: boolean
}
/** `copy` is the number to print on the copy, null when nothing prints yet. */
export type ApiTreasuryRequestAsked = {
  request: { id: number; no: string; type: ApiTreasuryRequestType; status: ApiTreasuryRequestStatus; waits_for: ApiTreasuryApproverRole | null }
  copy: number | null
  invoice: ApiInvoice
}

const query = (v: ApiTreasuryRequestQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const listTreasuryRequests = (view: ApiTreasuryRequestQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiTreasuryRequestList>("/api/treasury/requests", { query: { ...query(view), page }, signal })
export const getTreasuryRequest = (id: number, signal?: AbortSignal) => api.get<{ data: ApiTreasuryRequestDetail }>(`/api/treasury/requests/${id}`, { signal })
/** `left` is what was left of the invoice as the dialog showed it. */
export const approveTreasuryRequest = (id: number, body: { note: string | null; left: number }) => api.post<{ data: ApiTreasuryRequestDetail }>(`/api/treasury/requests/${id}/approve`, body)
export const rejectTreasuryRequest = (id: number, note: string) => api.post<{ data: ApiTreasuryRequestDetail }>(`/api/treasury/requests/${id}/reject`, { note })
export const exportTreasuryRequests = (view: ApiTreasuryRequestQuery, locale: "en" | "ar") => api.blob("/api/treasury/requests/export", { query: { ...query(view), locale } })
/** `save_key` is one UUID per dialog, so the same request sent again answers with the one it made. */
export const askTreasuryRequest = (invoiceId: number, body: ApiTreasuryRequestInput & { save_key: string }) => api.post<{ data: ApiTreasuryRequestAsked }>(`/api/billing/invoices/${invoiceId}/requests`, body)
