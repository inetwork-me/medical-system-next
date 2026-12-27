import { api } from "./client.ts"
import type { ApiPharmacyKind } from "./pharmacy-products.ts"
import type { ApiStockCategory, ApiStockName, ApiStockVatClass } from "./stock-products.ts"

/** Pharmacy > Products > one product (PHA-02): shapes and calls of /api/pharmacy/products/{id} (docs/api/pharmacy-product.md in the API repo). */
export type ApiPharmacySupplierRef = { id: number } & ApiStockName

export type ApiPharmacyBatchClosing = { kind: "sold_out" | "written_off" | "returned" | null; qty: number }

export type ApiPharmacyProductBatch = {
  id: number
  /** Its number in the selling order; null for a batch that cannot be sold. */
  place: number | null
  batch_no: string
  supplier: ApiPharmacySupplierRef | null
  invoice_no: string | null
  received_at: string | null
  expires_on: string
  qty: number
  received_qty: number
  cost: number | null
  /** The offer price, else the price of the batch, else the counter price. */
  price: number | null
  /** Null while packs are left. */
  closed: ApiPharmacyBatchClosing | null
  /** Null until the counter sells on the API (PHA-04), like every `sold` and `profit` here. */
  sold: null
  profit: null
}

/** One page of batches; `total` counts all of them. */
export type ApiPharmacyProductBatches = {
  rows: ApiPharmacyProductBatch[]
  total: { count: number; open: number; left: number; received: number; cost: number | null; suppliers: number; sold: null; profit: null }
  more: boolean
}

export type ApiPharmacyNextBatch = { id: number; batch_no: string; expires_on: string; qty: number; received_qty: number; supplier: ApiPharmacySupplierRef | null; oldest: boolean }

export type ApiPharmacyProductSupplier = ApiPharmacySupplierRef & { is_main: boolean; open: number; closed: number; cost: number | null; lead_days: number | null; written_off: number }

export type ApiPharmacyProductPage = {
  /** Today at the centre, YYYY-MM-DD. */
  today: string
  id: number
  sku: string
  gtin: string | null
  sfda_code: string | null
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  category: ApiStockCategory
  sub_en: string | null
  sub_ar: string | null
  rx: boolean
  cold_chain: boolean
  vat_class: ApiStockVatClass
  in_stock: number
  avg_cost: number | null
  price: number | null
  sfda_max_price: number | null
  /** Of the branch of the session; null until set. */
  reorder: { point: number | null; qty: number | null; supplier: ApiPharmacySupplierRef | null }
  /** What the counter would sell now, in its order. */
  next: ApiPharmacyNextBatch[]
  batches: ApiPharmacyProductBatches
  suppliers: ApiPharmacyProductSupplier[]
  sold: null
  profit: null
  edit: { kind: ApiPharmacyKind | null; supplier_id: number | null; rx_locked: boolean; version: string }
}

/** A null kind, supplier or level leaves what the product has. */
export type ApiPharmacyProductEdit = {
  version: string
  locale: "en" | "ar"
  name: string
  kind: ApiPharmacyKind | null
  supplier_id: number | null
  gtin: string | null
  sfda_code: string | null
  vat_class: ApiStockVatClass
  cold_chain: boolean
  rx: boolean
  reorder_point: number | null
  reorder_qty: number | null
}

export const getPharmacyProduct = (id: string, signal?: AbortSignal) => api.get<{ data: ApiPharmacyProductPage }>(`/api/pharmacy/products/${id}`, { signal })

export const listPharmacyProductBatches = (id: number, by: { view: "all" | "open"; offset: number }, signal?: AbortSignal) =>
  api.get<{ data: ApiPharmacyProductBatches }>(`/api/pharmacy/products/${id}/batches`, { query: by, signal })

export const updatePharmacyProductDetails = (id: number, body: ApiPharmacyProductEdit) => api.put<{ data: ApiPharmacyProductPage }>(`/api/pharmacy/products/${id}`, body)
