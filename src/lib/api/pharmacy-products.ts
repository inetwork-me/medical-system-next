import { api } from "./client.ts"
import type { ApiStockBranch, ApiStockCategory, ApiStockName, ApiStockVatClass } from "./stock-products.ts"

/** Pharmacy > Products (PHA-01): shapes and calls of /api/pharmacy (docs/api/pharmacy-products.md in the API repo). Products and batches are those of Stock. */
export type ApiPharmacyLookups = {
  /** Today at the centre, YYYY-MM-DD. */
  today: string
  session_branch_id: number | null
  branches: ApiStockBranch[]
  /** The branches the signed-in user may receive in; empty for a reader. */
  receive_branches: ApiStockBranch[]
  categories: ApiStockCategory[]
  suppliers: ({ id: number } & ApiStockName)[]
}

export type ApiPharmacyRx = "all" | "rx" | "otc"
export type ApiPharmacyFilters = { q: string; supplier_id: number | null; category: ApiStockCategory | null; rx: ApiPharmacyRx }

export type ApiPharmacyProduct = {
  id: number
  sku: string
  gtin: string | null
  name_en: string
  name_ar: string
  category: ApiStockCategory
  sub_en: string | null
  sub_ar: string | null
  rx: boolean
  cold_chain: boolean
  supplier: ({ id: number } & ApiStockName) | null
  more_suppliers: number
  open_batches: number
  /** Packs that have not expired, over the branches the user sees. */
  in_stock: number
  low: boolean
  avg_cost: number | null
  price: number | null
  /** Of the last 30 days, before VAT with the insurer's part in it; null when nothing was sold. */
  avg_sold: number | null
  /** After write-offs; null when nothing was sold or written off. */
  profit_30: number | null
  next: { batch_no: string; expires_on: string } | null
}

/** Figures of the whole catalogue: they follow neither the filters nor the search. */
export type ApiPharmacyTiles = {
  products: number
  low: number
  near: { batches: number; cost: number }
  stock: { cost: number; sells: number }
  /** `margin` is null without sales. */
  profit_30: { amount: number; margin: number | null }
}

export type ApiPharmacyProductList = { data: ApiPharmacyProduct[]; meta: { total: number; shown: number; more: boolean; tiles?: ApiPharmacyTiles } }

/** A choice of Receive a batch, with what the dialog fills in and the batches to sell in selling order. */
export type ApiPharmacyPick = {
  id: number
  sku: string
  name_en: string
  name_ar: string
  supplier_id: number | null
  supplier_cost: number | null
  last_cost: number | null
  price: number | null
  sfda_max_price: number | null
  batches: { branch_id: number; batch_no: string; expires_on: string; received_at: string | null }[]
}

export type ApiPharmacyFirstBatch = { batch_no: string; expires_on: string; qty: number; cost: number; price: number }
export type ApiPharmacyBatchInput = { request_key: string; product_id: number; supplier_id: number; branch_id: number; invoice_no: string | null } & ApiPharmacyFirstBatch
export type ApiPharmacyBatchSaved = { id: number; product_id: number; branch_id: number; batch_no: string; expires_on: string; qty: number; cost: number; price: number; sells_after: string | null }

export type ApiPharmacyKind = "stomach" | "heart" | "pain" | "antibiotics" | "respiratory" | "diabetes" | "vitamins" | "skin"
export type ApiPharmacyProductInput = {
  request_key: string
  name: string
  kind: ApiPharmacyKind
  supplier_id: number
  gtin: string | null
  sfda_code: string | null
  vat_class: ApiStockVatClass
  cold_chain: boolean
  rx: boolean
  reorder_point: number
  reorder_qty: number
  first_batch: ApiPharmacyFirstBatch | null
}
export type ApiPharmacyProductSaved = { id: number; sku: string; name_en: string; name_ar: string; short_en: string; short_ar: string; batch: ApiPharmacyBatchSaved | null }

const query = (f: ApiPharmacyFilters) => ({ q: f.q, supplier_id: f.supplier_id ?? undefined, category: f.category ?? undefined, rx: f.rx })

export const getPharmacyLookups = (signal?: AbortSignal) => api.get<{ data: ApiPharmacyLookups }>("/api/pharmacy/lookups", { signal })

export const listPharmacyProducts = (view: ApiPharmacyFilters & { offset: number; tiles: boolean }, signal?: AbortSignal) =>
  api.get<ApiPharmacyProductList>("/api/pharmacy/products", { query: { ...query(view), offset: view.offset, tiles: view.tiles ? 1 : undefined }, signal })

export const pickPharmacyProducts = (by: { q: string } | { id: number }, signal?: AbortSignal) =>
  api.get<{ data: ApiPharmacyPick[] }>("/api/pharmacy/products", { query: { pick: 1, ...("id" in by ? { product_id: by.id } : { q: by.q }) }, signal })

export const exportPharmacyProducts = (f: ApiPharmacyFilters, locale: string) => api.blob("/api/pharmacy/products/export", { query: { ...query(f), locale } })

export const receivePharmacyBatch = (body: ApiPharmacyBatchInput) => api.post<{ data: ApiPharmacyBatchSaved }>("/api/pharmacy/batches", body)
export const createPharmacyProduct = (body: ApiPharmacyProductInput) => api.post<{ data: ApiPharmacyProductSaved }>("/api/pharmacy/products", body)
