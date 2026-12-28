import { api } from "./client.ts"
import type { ApiClaimStatus, ApiInvoiceEvent, ApiZatcaStatus } from "./billing-invoice.ts"

/** Billing > Credit note page (BIL-04): shapes and calls of the credit note page (docs/api/billing-credit-note.md in the API repo). */

export type ApiCreditReason = "testsNotDone" | "notGiven" | "billedTwice" | "wrongPrice" | "other"
export type ApiRefundMethod = "card" | "cash" | "transfer" | "visitCredit"
export type ApiCreditStatus = "approval" | "refunded" | "issued"
export type ApiApprovalStatus = "pending" | "approved" | "rejected"
export type ApiCreditEventKind = "issued" | "claimAdjusted" | "refunded" | "approvalRequested" | "refundApproved" | "refundRejected"

export type ApiCreditSplit = { total: number; insurer: number; patient: number }

export type ApiCreditNote = {
  no: string
  issued_at: string
  status: ApiCreditStatus
  /** `discount`: made by an approved discount (TRY-03), never picked in the dialog. */
  reason: ApiCreditReason | "discount" | "returned"
  by_name: string | null
  center: { name_en: string; name_ar: string; vat_no: string; cr: string; city_en: string | null; city_ar: string | null }
  /** `id` and `mrn` are null for a walk-in customer of the pharmacy (PHA-04). */
  patient: { id: number | null; mrn: string | null; name_en: string; name_ar: string; gender: string | null }
  invoice: {
    no: string
    issued_at: string
    class: string | null
    payer: { key: string; name_en: string; name_ar: string; company: boolean }
    copay: { pct: number; cap: number | null }
    claim_no: string | null
    /** What stays on the invoice once this credit note is counted. */
    left: { count: number; consult_only: boolean }
  }
  lines: { position: number; item_en: string; item_ar: string; qty: number; price: number; vat_rate: number; net: number; vat: number; total: number }[]
  amounts: {
    subtotal: number
    vat: number
    total: number
    insurer: number
    patient: number
    vat_rate: number | null
    pct_split: boolean
    before: ApiCreditSplit
    after: ApiCreditSplit
    paid: number
    owes: number
    balance: number
  }
  refund: {
    amount: number
    method: ApiRefundMethod
    receipt: boolean
    state: "paid" | "pending" | "rejected"
    at: string | null
    by_name: string | null
    card_paid: boolean
    /** The card scheme the patient paid with. */
    card_brand: "mada" | "card" | "applepay" | null
    /** The ending of that card, or null when the payment stored none. */
    card_last4: string | null
  } | null
  approval: {
    status: ApiApprovalStatus
    approver_name: string | null
    approver_role: ApiRefundApproverRole | null
    /** The signed-in person may approve refunds and has a role that covers this one. */
    viewer_covers: boolean
    asked_by_id: number | null
    asked_by_name: string | null
    asked_role: string | null
    asked_at: string
    note: string | null
    decided_by_name: string | null
    decided_at: string | null
    decision_note: string | null
  } | null
  claim: { no: string; from: number; to: number; status: ApiClaimStatus | null; sent_at: string | null } | null
  zatca: { status: ApiZatcaStatus; type: string; code: number; uuid: string; hash: string | null; qr: string | null; reported_at: string | null }
  events: (Omit<ApiInvoiceEvent, "kind"> & { kind: ApiCreditEventKind })[]
}

/** Who a refund above the person's limit waits for (SET-16). `admin`: no role of the card covers the amount. */
export type ApiRefundApproverRole = "cashier" | "treasurer" | "branch_manager" | "finance" | "admin"
export type ApiRefundApprover = { role: ApiRefundApproverRole; /** null is no limit. */ limit: number | null; name: string }
/** The signed-in person's own refund limit in the session branch (0 is none, null is no limit) and who can be asked above it, lowest role first. */
export type ApiRefundLimit = { limit: number | null; approvers: ApiRefundApprover[] }

export type IssueCreditNoteInput = {
  lines: number[]
  reason: ApiCreditReason
  refund_method?: ApiRefundMethod | null
  receipt?: boolean
  note?: string | null
}

export const getBillingCreditNote = (no: string, signal?: AbortSignal) =>
  api.get<{ data: ApiCreditNote }>(`/api/billing/credit-notes/${encodeURIComponent(no)}`, { signal })

export const getBillingRefundLimit = (signal?: AbortSignal) => api.get<{ data: ApiRefundLimit }>("/api/billing/settings/refund-limit", { signal })

export const issueBillingCreditNote = (invoiceId: number, body: IssueCreditNoteInput) =>
  api.post<{ data: ApiCreditNote }>(`/api/billing/invoices/${invoiceId}/credit-notes`, body)

export const decideBillingRefund = (no: string, body: { decision: "approve" | "reject"; note?: string | null }) =>
  api.post<{ data: ApiCreditNote }>(`/api/billing/credit-notes/${encodeURIComponent(no)}/approval`, body)
