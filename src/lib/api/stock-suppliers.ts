import { api } from "./client.ts"

/** Stock > Suppliers (STK-02): shapes and calls of /api/stock/suppliers (docs/api/stock-suppliers.md in the API repo). */
export type ApiStockSupplier = {
  id: number
  name_en: string
  name_ar: string
  about_en: string | null
  about_ar: string | null
  /** How many products the supplier supplies. */
  products: number
  /** Average days from sent to received over the last 90 days; null with no delivery in that time. */
  delivers_in: number | null
  /** Units received out of units ordered over the last 90 days, whole percent; null with no delivery in that time. */
  fill_rate: number | null
}

export type ApiStockSupplierList = { data: ApiStockSupplier[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiStockPayDays = 30 | 45 | 60 | 90

export type ApiStockSupplierInput = { name: string; cr_number: string; vat_number: string; pay_days: ApiStockPayDays; orders_email: string | null }

export const listStockSuppliers = (page: number, signal?: AbortSignal) => api.get<ApiStockSupplierList>("/api/stock/suppliers", { query: { page }, signal })

/** 422 `supplier_taken` names the supplier that already has the name or the commercial registration. */
export const createStockSupplier = (input: ApiStockSupplierInput) => api.post<{ data: ApiStockSupplier }>("/api/stock/suppliers", input)
