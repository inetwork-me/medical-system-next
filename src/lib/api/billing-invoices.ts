import { api } from "./client.ts"
import type { ApiInvoiceStatus, ApiZatcaStatus } from "./billing-invoice.ts"

/** Billing > Invoices list (BIL-01): shapes and calls of the list and its export (docs/api/billing-invoices.md in the API repo). */

export const INVOICE_FILTERS = ["all", "unpaid", "part", "paid", "refunded"] as const
export type ApiInvoiceFilter = (typeof INVOICE_FILTERS)[number]

export type ApiInvoiceRow = {
  id: number
  no: string
  issued_at: string
  /** `id` and `mrn` are null for a walk-in customer of the pharmacy (PHA-04). */
  patient: { id: number | null; mrn: string | null; name_en: string; name_ar: string }
  payer: { key: string; name_en: string; name_ar: string; company: boolean }
  doctor: { name_en: string; name_ar: string } | null
  clinic: { name_en: string; name_ar: string } | null
  /** "consult" is worded "<clinic> visit"; "item" carries the first line's name. */
  service: { kind: "consult" | "item" | null; name_en: string | null; name_ar: string | null }
  total: number
  patient_pays: number
  status: ApiInvoiceStatus
  zatca_status: ApiZatcaStatus
}

export type ApiInvoiceCounts = Record<ApiInvoiceFilter, number>

export type ApiInvoiceList = {
  data: ApiInvoiceRow[]
  meta: { month: string; page: number; per_page: number; total: number; last_page: number; counts: ApiInvoiceCounts; pending_zatca: number }
}

export type ApiInvoiceQuery = { status: ApiInvoiceFilter; q: string; page: number; per_page: number }

export const listBillingInvoices = (view: ApiInvoiceQuery, signal?: AbortSignal) =>
  api.get<ApiInvoiceList>("/api/billing/invoices", { query: { status: view.status === "all" ? undefined : view.status, q: view.q || undefined, page: view.page, per_page: view.per_page }, signal })

export type ApiExportPeriod = "month" | "last7" | "last_month" | "year"

export type ExportInvoicesInput = {
  period: ApiExportPeriod
  only_filter: boolean
  status: ApiInvoiceFilter
  q: string
  vat_column: boolean
  names: boolean
  locale: "en" | "ar"
}

/** The CSV of the invoices of a period. The server logs who asked, what, the period, the rows and whether names went out. */
export const exportBillingInvoices = (input: ExportInvoicesInput) =>
  api.postBlob("/api/billing/exports", { what: "invoices", format: "csv", ...input, q: input.q || null, status: input.status === "all" ? null : input.status })

