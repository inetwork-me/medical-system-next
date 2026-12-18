import { api } from "./client.ts"

/** Billing > Invoice page (BIL-02): shapes and calls of the invoice page (docs/api/billing-invoice.md in the API repo). */

export type ApiInvoiceStatus = "unpaid" | "part" | "paid" | "refunded"
export type ApiZatcaStatus = "pending" | "reported" | "cleared" | "failed"
export type ApiPayMethod = "cash" | "mada" | "card" | "applepay" | "transfer"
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
}

export type ApiInvoiceCredit = { cn_no: string; lines: number[] | null; total: number; refund: number; pending: number }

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

export type ApiInvoice = {
  id: number
  no: string
  issued_at: string
  status: ApiInvoiceStatus
  center: { name_en: string; name_ar: string; vat_no: string; cr: string; billing_email: string; city_en: string | null; city_ar: string | null; refund_days: number }
  patient: { id: number; mrn: string; name_en: string; name_ar: string; mobile: string | null; email: string | null; gender: string | null }
  visit: { id: number; number: string; at: string | null } | null
  clinic: { name_en: string; name_ar: string } | null
  doctor: { name_en: string; name_ar: string } | null
  payer: { key: string; name_en: string; name_ar: string; company: boolean }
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
