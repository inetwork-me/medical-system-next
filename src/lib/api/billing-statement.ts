import { api } from "./client.ts"
import type { ApiClaimStatus, ApiPayMethod, ApiZatcaStatus } from "./billing-invoice.ts"

/** Billing > Patient statement (BIL-14): shapes and calls of the statement page (docs/api/billing-statement.md in the API repo). */

export type ApiStatementKind = "invoice" | "insurer" | "payment"
export type ApiStatementWhat = "invoice" | "insurer_share" | "payment" | "refund" | "discount"
export type ApiStatementFilter = "all" | "invoices" | "payments" | "insurer"
export type ApiStatementInsurer = { key: string; name_en: string; name_ar: string }

export type ApiStatementRow = {
  at: string
  /** The document: invoice number, claim number (null when not claimed), credit note number, receipt number, request number of a discount. */
  doc: string | null
  /** The receipt number of a payment; null on the others. */
  receipt_no: string | null
  /** The invoice number to open, or null. */
  link: string | null
  kind: ApiStatementKind
  what: ApiStatementWhat
  invoice_no: string
  service_en: string | null
  service_ar: string | null
  doctor_en: string | null
  doctor_ar: string | null
  charged: number
  credited: number
  balance: number
  insurer?: ApiStatementInsurer & { pct: number }
  detail: { zatca_status?: ApiZatcaStatus; claimed?: boolean; claim_status?: ApiClaimStatus | null; method?: ApiPayMethod; by_name?: string | null; cancelled?: boolean }
}

export type ApiStatement = {
  patient: { id: number; mrn: string; name_en: string; name_ar: string; has_mobile: boolean }
  center: { name_en: string; name_ar: string; vat_no: string; cr: string; city_en: string | null; city_ar: string | null }
  since: string | null
  kpis: {
    billed: { total: number; count: number }
    paid: { total: number; count: number; methods: ApiPayMethod[] }
    insurer: { total: number; insurer: ApiStatementInsurer | null; cover_pct: number | null }
    balance: { total: number; open: number; first_open_no: string | null }
  }
  rows: ApiStatementRow[]
  meta: { total_rows: number; capped: boolean; earlier_balance: number; max_rows: number }
}

export const getBillingStatement = (patientId: number, signal?: AbortSignal) =>
  api.get<{ data: ApiStatement }>(`/api/billing/patients/${patientId}/statement`, { signal })

/** Records the PDF download in the audit log; the PDF itself is made in the browser. */
export const recordBillingStatementExport = (patientId: number) =>
  api.post<{ data: { recorded: boolean } }>(`/api/billing/patients/${patientId}/statement/exports`, {})
