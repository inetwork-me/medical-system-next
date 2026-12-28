import { api } from "./client.ts"

/** Billing > Invoice page (BIL-02): shapes and calls of the invoice page (docs/api/billing-invoice.md in the API repo). */

export type ApiInvoiceStatus = "unpaid" | "part" | "paid" | "refunded"
export type ApiZatcaStatus = "pending" | "reported" | "cleared" | "failed"
/** `cheque` is for invoices of business accounts only (SAL-07). */
export type ApiPayMethod = "cash" | "mada" | "card" | "applepay" | "transfer" | "cheque"
export type ApiClaimStatus = "ready" | "review" | "approved" | "part" | "rejected" | "needsPreauth"

export type ApiInvoiceLine = {
  position: number
  service_code: string | null
  item_en: string
  item_ar: string
  qty: number
  price: number
  vat_rate: number
  vat_rule: string | null
  net: number
  vat: number
  total: number
  source: { kind: string; ref: string | null } | null
}

export type ApiInvoicePayment = {
  id: number
  amount: number
  method: ApiPayMethod
  terminal: string | null
  approval_code: string | null
  last4: string | null
  sms_receipt: boolean
  paid_at: string
  by_name: string | null
  /** Given by the server (TRY-03). */
  receipt_no: string
  /** The person who reads took it, so somebody else has to approve its cancellation. */
  taken_by_me: boolean
  /** Copies printed after the original. */
  copies: number
  /** A cancelled payment stays in the list and counts in no total. */
  cancelled: { at: string; by_name: string | null; reason: "wrong_patient" | "paid_twice" | "wrong_amount" } | null
}

export type ApiInvoiceCredit = { cn_no: string; lines: number[] | null; total: number; /** The part that lowers only the patient's share. */ discount: number; refund: number; pending: number }

export type ApiInvoiceEvent = {
  id: number
  kind: string
  at: string
  by_name: string | null
  meta: Record<string, unknown> | null
}

export type ApiInvoiceTotals = {
  subtotal: number
  vat: number
  total: number
  insurer_share: number
  patient_share: number
  paid: number
  refunded: number
  credited: number
  balance: number
  /** The one VAT rate of every line, or null when the lines carry different rates. */
  vat_rate: number | null
  capped: boolean
  net: { total: number; insurer: number; patient: number }
}

export type ApiInvoiceRequestType = "discount" | "cancel_receipt" | "reprint"
export type ApiInvoiceRequestRole = "cashier" | "treasurer" | "branch_manager" | "finance" | "admin"
/** A discount, a cancelled receipt or a copy asked for on this invoice (TRY-03); `amount` is in riyals. */
export type ApiInvoiceRequest = {
  id: number
  no: string
  type: ApiInvoiceRequestType
  status: "waiting" | "approved" | "rejected" | "logged"
  payment_id: number | null
  amount: number
  copy_no: number | null
  waits_for: ApiInvoiceRequestRole | null
  /** An approved copy prints once. */
  printed: boolean
  decision_note: string | null
  decided_by_name: string | null
  decided_at: string | null
}
/** What the person who reads decides alone (null is no limit) and who is asked above it, lowest role first. */
export type ApiInvoiceRequestLimit = { limit: number | null; approvers: { role: ApiInvoiceRequestRole; limit: number | null; name: string }[] }

export type ApiInvoice = {
  id: number
  no: string
  issued_at: string
  status: ApiInvoiceStatus
  center: { name_en: string; name_ar: string; vat_no: string; cr: string; billing_email: string; city_en: string | null; city_ar: string | null; refund_days: number }
  /** `id` and `mrn` are null for a walk-in customer of the pharmacy (PHA-04). */
  patient: { id: number | null; mrn: string | null; name_en: string; name_ar: string; mobile: string | null; email: string | null; gender: string | null }
  visit: { id: number; number: string; at: string | null } | null
  clinic: { name_en: string; name_ar: string } | null
  doctor: { name_en: string; name_ar: string } | null
  /** `account`: billed to a business account, so the company pays all of it (SAL-07). `vat_number` is the VAT number of that company. */
  payer: { key: string; name_en: string; name_ar: string; company: boolean; account: boolean; vat_number: string | null }
  class: string | null
  copay: { pct: number; cap: number | null }
  lines: ApiInvoiceLine[]
  totals: ApiInvoiceTotals
  payments: ApiInvoicePayment[]
  credits: ApiInvoiceCredit[]
  claim: { no: string; amount: number; status: ApiClaimStatus | null; sent_at: string | null } | null
  note: string | null
  manual: boolean
  zatca: { status: ApiZatcaStatus; type: string | null; uuid: string | null; hash: string | null; qr: string | null; reported_at: string | null }
  events: ApiInvoiceEvent[]
  requests: ApiInvoiceRequest[]
  /** Null when Treasury or its Requests tab is off at the branch, or the person cannot ask. */
  request_limits: Record<ApiInvoiceRequestType, ApiInvoiceRequestLimit> | null
}

export type ApiTerminal = { code: string; name_en: string; name_ar: string }

export type RecordPaymentInput = {
  amount: number
  method: ApiPayMethod
  terminal?: string | null
  approval_code?: string | null
  last4?: string | null
  sms_receipt?: boolean
}

export const getBillingInvoice = (no: string, signal?: AbortSignal) =>
  api.get<{ data: ApiInvoice }>(`/api/billing/invoices/${encodeURIComponent(no)}`, { signal })

export const listBillingTerminals = (signal?: AbortSignal) => api.get<{ data: ApiTerminal[] }>("/api/billing/lookups/terminals", { signal })

export const recordBillingPayment = (invoiceId: number, body: RecordPaymentInput) =>
  api.post<{ data: ApiInvoice }>(`/api/billing/invoices/${invoiceId}/payments`, body)
