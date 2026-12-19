import { api } from "./client.ts"
import type { ApiPayMethod } from "./billing-invoice.ts"

/** Patients > Patient file > Payments (PAT-06): shapes and calls of the tab (docs/api/patient-payments.md in the API repo). */

/** The screen's status of an invoice: pending (unpaid or part paid), paid, void (everything paid went back). */
export type ApiPatientInvoiceStatus = "pending" | "paid" | "void"

export type ApiPatientInvoiceRow = {
  id: number
  no: string
  issued_at: string
  service_en: string | null
  service_ar: string | null
  /** The method of the last payment, or null when nothing was paid. */
  method: ApiPayMethod | null
  total: number
  insurance: number
  share: number
  status: ApiPatientInvoiceStatus
}

/** The invoice the banner collects on: the oldest one that still owes money. */
export type ApiPatientCollect = { id: number; no: string; issued_at: string; total: number; insurance: number; due: number }

export type ApiPatientBilling = {
  data: {
    patient: { id: number; mrn: string; name_en: string; name_ar: string; has_mobile: boolean }
    tiles: { billed: number; covered: number; paid: number; due: number }
    since: string | null
    collect: ApiPatientCollect | null
    rows: ApiPatientInvoiceRow[]
  }
  meta: { page: number; per_page: number; total: number; last_page: number; can_collect: boolean }
}

export type ApiPatientReceipt = {
  invoice_no: string
  /** Always null until the numbering settings have a receipt series (D9). */
  receipt_no: string | null
  status: ApiPatientInvoiceStatus
  at: string
  method: ApiPayMethod | null
  service_en: string | null
  service_ar: string | null
  doctor_en: string | null
  doctor_ar: string | null
  subtotal: number
  vat: number
  total: number
  insurance: number
  paid: number
  due: number
  center: { name_en: string; name_ar: string; vat_no: string; cr: string; city_en: string | null; city_ar: string | null }
  patient: { id: number; mrn: string; name_en: string; name_ar: string }
}

/** The screen has no pager: it asks for the newest invoices up to the server's cap in one response (D164). */
export const PATIENT_INVOICES_CAP = 500

export const getPatientBilling = (patient: string, page: number, signal?: AbortSignal) =>
  api.get<ApiPatientBilling>(`/api/patients/${encodeURIComponent(patient)}/billing`, { query: { page, per_page: PATIENT_INVOICES_CAP }, signal })

export const getPatientReceipt = (patient: string, invoiceNo: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPatientReceipt }>(`/api/patients/${encodeURIComponent(patient)}/billing/invoices/${encodeURIComponent(invoiceNo)}/receipt`, { signal })
