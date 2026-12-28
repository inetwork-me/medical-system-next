import { api } from "./client.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Pharmacy > Suppliers (PHA-06): shapes and calls of /api/pharmacy/suppliers (docs/api/pharmacy-suppliers.md in the API repo). */
export type ApiPharmacySupplier = {
  id: number
  about_en: string | null
  about_ar: string | null
  /** Batches with packs left, over every branch the user may see. */
  batches: number
  /** Products linked to the supplier in Stock. */
  products: number
  /** Of the last 30 days, as "By supplier" of Profit and loss; null without sales. */
  margin: number | null
  write_offs: number
  /** "YYYY-MM-DD", null when no batch has a received date. */
  last_delivery: string | null
  orders_email: string | null
} & ApiStockName

/** 20 suppliers after `offset`, the most batches in stock first. `next` is the offset of the next page, null after the last. */
export const listPharmacySuppliers = (offset: number, signal?: AbortSignal) =>
  api.get<{ data: ApiPharmacySupplier[]; meta: { total: number; next: number | null } }>("/api/pharmacy/suppliers", { query: { offset }, signal })
