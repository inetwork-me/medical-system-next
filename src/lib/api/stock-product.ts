import { api } from "./client.ts"
import type { ApiStockCategory, ApiStockName, ApiStockVatClass } from "./stock-products.ts"

/** Stock > Products > one product (STK-03): shapes and calls of /api/stock/products/{id} (docs/api/stock-product.md in the API repo). */
export type ApiStockPriceKey = "counter" | "online" | "business" | "cost"
export type ApiStockAdjustReason = "damaged" | "lost" | "found" | "sample"

/** A branch with its live quantity (expired stock is not counted) and its reorder point; null until one is set. */
export type ApiStockProductBranch = { id: number; qty: number; reorder_point: number | null; reorder_qty: number | null } & ApiStockName

export type ApiStockProductBatch = {
  id: number
  branch_id: number
  batch_no: string
  /** YYYY-MM-DD */
  expires_on: string
  qty: number
  state: "ok" | "sell_first" | "expired"
  months_left: number
}

export type ApiStockProductSupplier = { id: number; cost: number | null; lead_days: number | null; is_main: boolean } & ApiStockName

export type ApiStockProductPage = {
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
  controlled: boolean
  cold_chain: boolean
  vat_class: ApiStockVatClass
  /** SAR; each one is null until a first batch or a person sets it. */
  prices: { counter: number | null; online: number | null; business: number | null; cost: number | null }
  sfda_max_price: number | null
  /** Whole percent of the counter price; null without a cost or a counter price. */
  margin: number | null
  total: number
  /** The branch Adjust stock works on. */
  session_branch_id: number
  branches: ApiStockProductBranch[]
  /** Batches with stock left, by branch and then the nearest expiry. */
  batches: ApiStockProductBatch[]
  suppliers: ApiStockProductSupplier[]
  /** Always null until sales are recorded in the system. */
  sold: null
}

type Page = { data: ApiStockProductPage }

export const getStockProduct = (id: string, signal?: AbortSignal) => api.get<Page>(`/api/stock/products/${id}`, { signal })

/** `expected` is the System number shown. 409 `stock_changed`, 422 `stock_not_enough` and `stock_no_batch` carry the quantity now (`ApiError.system`). */
export const adjustStockProduct = (id: number, input: { reason: ApiStockAdjustReason; change: number; expected: number; note: string | null }) =>
  api.post<Page>(`/api/stock/products/${id}/adjust`, input)

export const updateStockPrices = (id: number, prices: Record<ApiStockPriceKey, number>) => api.put<Page>(`/api/stock/products/${id}/prices`, prices)

export const updateStockReorder = (id: number, branches: { branch_id: number; point: number; qty: number }[]) => api.put<Page>(`/api/stock/products/${id}/reorder`, { branches })
