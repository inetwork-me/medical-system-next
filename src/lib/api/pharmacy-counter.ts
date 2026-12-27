import { api } from "./client.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Pharmacy > Counter (PHA-04): shapes and calls of /api/pharmacy/counter and /api/pharmacy/sales (docs/api/pharmacy-counter.md in the API repo). Everything is the branch of the session. */
export type ApiCounterBatch = { id: number; batch_no: string; expires_on: string; received_at: string | null; qty: number; price: number; supplier: ApiStockName | null }

export type ApiCounterProduct = ApiStockName & {
  id: number
  sku: string
  gtin: string | null
  short_en: string
  short_ar: string
  /** Also true for a controlled drug. */
  rx: boolean
  controlled: boolean
  /** 0.15 or 0. */
  vat_rate: number
  /** The counter price; null until a batch brings one. */
  price: number | null
  /** The ones that can be sold now, in selling order. */
  batches: ApiCounterBatch[]
}

export type ApiCounterPatientHit = ApiStockName & { id: number; mrn: string; prescriptions: { id: number; code: string; written_at: string }[] }
export type ApiCounterPatient = ApiStockName & { id: number; mrn: string; age: number | null; insured: boolean }
export type ApiCounterPrescription = {
  id: number
  code: string
  no: string
  prescriber: ApiStockName | null
  written_at: string
  valid_until: string
  items: (ApiStockName & { id: number; medicine_id: number | null; qty: number; left: number })[]
}
export type ApiCounterPatientCard = { patient: ApiCounterPatient; prescription: ApiCounterPrescription | null }

export type ApiSkipReason = "packInHand" | "patientAsked" | "otherBranch" | "damaged"
export type ApiSaleLineInput = { product_id: number; batch_id: number; qty: number; skip_reason: ApiSkipReason | null }
export type ApiSaleInput = { patient_id: number | null; prescription_id: number | null; lines: ApiSaleLineInput[] }

export type ApiSaleProblemCode = "product_gone" | "batch_gone" | "not_enough" | "no_price" | "reason_needed" | "rx_needed" | "not_on_rx" | "over_rx" | "controlled_not_allowed"
export type ApiSaleProblem = { code: ApiSaleProblemCode; left?: number; batch_no?: string }

export type ApiSaleWarning =
  | (ApiStockName & { key: string; kind: "allergy"; allergy: string; product_ids: number[] })
  | { key: string; kind: "interaction"; severity: string; a: { id: number } & ApiStockName; b: { id: number } & ApiStockName; text_en: string; text_ar: string; advice_en: string | null; advice_ar: string | null; product_ids: number[] }

export type ApiSaleQuote = {
  lines: { product_id: number; batch_id: number; qty: number; price: number; total: number; on_rx: boolean; skipped: { id: number; batch_no: string } | null; problem: ApiSaleProblem | null }[]
  products: ApiCounterProduct[]
  totals: { subtotal: number; vat: number; total: number; insurer_share: number; patient_pays: number }
  /** Null for a walk-in customer. */
  cover: { pct: number; amount: number; reason: "no_cover" | "not_this_branch" | "needs_approval" | null } | null
  warnings: ApiSaleWarning[]
  /** The ID of the person collecting is needed. */
  controlled: boolean
}

/** `open`: this person took it back and did not finish it. */
export type ApiHeldSale = { id: number; no: string; items: number; held_at: string; open: boolean }
export type ApiHeldSaleOpened = { id: number; no: string; patient: ApiCounterPatient | null; prescription: ApiCounterPrescription | null; lines: ApiSaleLineInput[] }

export type ApiSaleMethod = "card" | "cash" | "split"
export type ApiCollectorId = "national" | "iqama" | "passport"
export type ApiSalePayInput = ApiSaleInput & {
  request_key: string
  sale_id: number | null
  method: ApiSaleMethod
  cash: number | null
  card: number | null
  /** What the screen says the patient pays: compared by the server, never used. */
  expected: number
  override_keys: string[]
  override_reason: string | null
  collector: { id_type: ApiCollectorId; last4: string } | null
}
/** `mobile` is masked. */
export type ApiSalePaid = { id: number; no: string; invoice_no: string; patient_pays: number; mobile: string | null }

export type ApiSaleReceipt = {
  id: number
  no: string
  invoice_no: string
  sold_at: string
  centre: ApiStockName & { vat: string | null; cr: string | null }
  branch: ApiStockName
  patient: (ApiStockName & { mrn: string }) | null
  seller: ApiStockName | null
  lines: (ApiStockName & { sku: string; batch_no: string; expires_on: string; qty: number; price: number; vat_rate: number; total: number })[]
  totals: ApiSaleQuote["totals"]
  payments: { method: "card" | "cash"; amount: number }[]
  /** The ZATCA payload. */
  qr: string | null
}

export const searchCounterProducts = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiCounterProduct[]; meta: { today: string } }>("/api/pharmacy/counter/products", { query: { q }, signal })
export const searchCounterPatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiCounterPatientHit[] }>("/api/pharmacy/counter/patients", { query: { q }, signal })
export const getCounterPatient = (id: number) => api.get<{ data: ApiCounterPatientCard }>("/api/pharmacy/counter/patients", { query: { patient_id: id } })
export const getCounterPrescription = (id: number) => api.get<{ data: ApiCounterPatientCard }>(`/api/pharmacy/counter/prescriptions/${id}`)

/** Amounts, cover, problems and warnings of the lines. Saves nothing. */
export const quotePharmacySale = (body: ApiSaleInput, signal?: AbortSignal) => api.post<{ data: ApiSaleQuote }>("/api/pharmacy/sales/quote", body, { signal })

export const listHeldSales = (signal?: AbortSignal) => api.get<{ data: ApiHeldSale[] }>("/api/pharmacy/sales/held", { signal })
export const holdPharmacySale = (body: ApiSaleInput & { request_key: string; sale_id: number | null }) => api.post<{ data: { id: number; no: string } }>("/api/pharmacy/sales/held", body)
export const openHeldSale = (id: number) => api.delete<{ data: ApiHeldSaleOpened }>(`/api/pharmacy/sales/held/${id}`, { query: { as: "open" } })
export const clearHeldSale = (id: number) => api.delete<unknown>(`/api/pharmacy/sales/held/${id}`, { query: { as: "clear" } })

export const payPharmacySale = (body: ApiSalePayInput) => api.post<{ data: ApiSalePaid }>("/api/pharmacy/sales", body)
export const getSaleReceipt = (id: number) => api.get<{ data: ApiSaleReceipt }>(`/api/pharmacy/sales/${id}/receipt`)
