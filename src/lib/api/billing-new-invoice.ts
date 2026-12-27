import { api } from "./client.ts"

/** Billing > New invoice (BIL-03): shapes and calls of the form (docs/api/billing-new-invoice.md in the API repo). */

export type ApiNiPayerKey = "insurance" | "cash" | "company"
export type ApiNiVatRule = "standard" | "citizen" | "zero"

export type ApiNiPatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  vat_rule: ApiNiVatRule
}

export type ApiNiVisit = {
  id: number
  number: string
  at: string | null
  clinic: { name_en: string; name_ar: string } | null
  doctor: { name_en: string; name_ar: string } | null
}

export type ApiNiService = {
  code: string
  name_en: string
  name_ar: string
  /** The price (SAR, before VAT) for each payer: cash and the insurers by key. */
  prices: Record<string, number>
}

export type ApiNiCompany = { id: number; name_en: string; name_ar: string }
/** The Insurance payer is off until the insurers page (BIL-06): the API serves the company accounts only. */
export type ApiNiPayers = { companies: ApiNiCompany[] }

/** `sources`: the scans (exam numbers) this line invoices, never more than its quantity. */
export type ApiNiLine = { code: string; qty: number; sources?: string[] }

/** A line the patient already had done and is not invoiced for: the checked-in scans of this branch. */
export type ApiNiReadyLine = { service: ApiNiService; qty: number; sources: string[] }

export type ApiNiDraft = {
  patient: ApiNiPatient
  visit: ApiNiVisit | null
  payer: "cash" | "company"
  company_id: number | null
  lines: { service: ApiNiService; qty: number; sources?: string[] }[]
  note: string
  saved_at: string | null
}

export type NewInvoiceInput = {
  patient_id: number
  visit_id: number | null
  payer: "cash" | "company"
  company_id?: number
  lines: ApiNiLine[]
  note: string | null
}

export type SaveDraftInput = Omit<NewInvoiceInput, "visit_id" | "lines"> & { visit_id: number | null; lines: ApiNiLine[] }

export type ApiIssuedInvoice = {
  id: number
  no: string
  status: "unpaid" | "part" | "paid" | "refunded"
  totals: { subtotal: number; vat: number; total: number; insurer_share: number; patient_share: number }
  zatca: { status: "pending" | "reported" | "cleared" | "failed"; type: string; uuid: string }
}

export const searchBillingPatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiNiPatient[] }>("/api/billing/lookups/patients", { query: { q }, signal })

export const listOpenVisits = (patientId: number, signal?: AbortSignal) => api.get<{ data: ApiNiVisit[]; ready: ApiNiReadyLine[] }>(`/api/patients/${patientId}/open-visits`, { signal })

export const searchBillingServices = (q: string, signal?: AbortSignal) => api.get<{ data: ApiNiService[] }>("/api/billing/lookups/services", { query: { q }, signal })

export const getBillingPayers = (signal?: AbortSignal) => api.get<{ data: ApiNiPayers }>("/api/billing/lookups/payers", { signal })

export const getInvoiceDraft = (signal?: AbortSignal) => api.get<{ data: ApiNiDraft | null }>("/api/billing/invoice-drafts/me", { signal })

export const saveInvoiceDraftLive = (body: SaveDraftInput) => api.put<{ data: ApiNiDraft | null }>("/api/billing/invoice-drafts/me", body)

export const issueBillingInvoice = (body: NewInvoiceInput) => api.post<{ data: ApiIssuedInvoice }>("/api/billing/invoices", body)
