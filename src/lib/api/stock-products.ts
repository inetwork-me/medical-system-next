import { api } from "./client.ts"

/** Stock > Products (STK-01): shapes and calls of /api/stock/lookups and /api/stock/products (docs/api/stock-products.md in the API repo). */
export type ApiStockName = { name_en: string; name_ar: string }
export type ApiStockBranch = { id: number; key: string } & ApiStockName
export type ApiStockCategory = "medicines" | "diabetes" | "vitamins" | "optical" | "skin" | "supplies"
export type ApiStockVatClass = "zero" | "standard"

/** The open branches the signed-in user may see, in the order the stock column names them. */
export type ApiStockLookups = {
  branches: ApiStockBranch[]
  categories: ApiStockCategory[]
  vat_classes: { key: ApiStockVatClass; rate: number }[]
  suppliers: ({ id: number } & ApiStockName)[]
}

export type ApiStockProductFilter = "all" | "medicines" | "low" | "out" | "controlled"

export type ApiStockProduct = {
  id: number
  sku: string
  gtin: string | null
  sfda_code: string | null
  name_en: string
  name_ar: string
  category: ApiStockCategory
  sub_en: string | null
  sub_ar: string | null
  rx: boolean
  controlled: boolean
  cold_chain: boolean
  /** Counter price, SAR; null until a first batch brings one. */
  price: number | null
  /** One entry per branch of the lookups, same order; null where the branch does not keep the product. Expired stock is not counted. */
  stock: { branch_id: number; qty: number | null }[]
  /** Out wins over low; the branch is the first in that state. */
  status: { kind: "out" | "low" | "ok"; branch_id: number | null }
}

/** Figures of the whole catalogue: they follow neither the filter nor the search. */
export type ApiStockTotals = { all: number; low: number; out: number }

export type ApiStockProductList = { data: ApiStockProduct[]; meta: { page: number; per_page: number; total: number; last_page: number; totals: ApiStockTotals } }

export type ApiStockProductInput = {
  gtin: string
  sfda_code: string | null
  name: string
  category: ApiStockCategory
  price: number
  vat_class: ApiStockVatClass
  rx: boolean
  controlled: boolean
}

export type ApiStockProductSaved = { data: ApiStockProduct; meta: { totals: ApiStockTotals } }

export const getStockLookups = (signal?: AbortSignal) => api.get<{ data: ApiStockLookups }>("/api/stock/lookups", { signal })

export const listStockProducts = (view: { filter: ApiStockProductFilter; q: string; page: number }, signal?: AbortSignal) =>
  api.get<ApiStockProductList>("/api/stock/products", { query: { filter: view.filter, q: view.q, page: view.page }, signal })

/** 422 `barcode_taken` names the product that already has the barcode. */
export const createStockProduct = (input: ApiStockProductInput) => api.post<ApiStockProductSaved>("/api/stock/products", input)
