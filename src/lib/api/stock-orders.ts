import { api } from "./client.ts"

/** Stock > Purchasing (STK-07): shapes and calls of /api/stock/orders (docs/api/stock-orders.md in the API repo). */
export type ApiStockOrderStatus = "draft" | "awaiting_approval" | "sent" | "partly_received" | "received"

type Named = { id: number; name_en: string; name_ar: string }

export type ApiStockOrder = {
  id: number
  /** PO-2612-014 */
  number: string
  supplier: Named
  branch: Named
  items: number
  /** Before VAT, in riyals. Null when the cost of an item is not known. */
  total: number | null
  status: ApiStockOrderStatus
  /** A draft made by the nightly suggestion. */
  suggested: boolean
  /** Saudi day, 2027-01-06. */
  expected_on: string | null
}

export type ApiStockOrderList = {
  data: ApiStockOrder[]
  /** `open` is the number of all open orders, for the tab. */
  meta: { page: number; per_page: number; total: number; last_page: number; open: number }
}

export type ApiStockOrderSuggestion = {
  /** Null when there is no supplier yet. */
  supplier: Named | null
  branch_id: number | null
  /** The branches this person may order for. */
  branches: Named[]
  items: number
  total: number | null
  days: number | null
  arrives_on: string | null
  needs_approval: boolean
  approval_over: number
  /** Stands for the items shown; goes back with the order. */
  version: string
}

export type ApiStockOrderInput = { supplier_id: number; branch_id: number; version: string }

export const listStockOrders = (page: number, signal?: AbortSignal) => api.get<ApiStockOrderList>("/api/stock/orders", { query: { page }, signal })

export const getOpenStockOrders = (signal?: AbortSignal) => api.get<{ data: { open: number } }>("/api/stock/orders/open", { signal })

/** Without a supplier the first one by name, without a branch the one of the session. */
export const getStockOrderSuggestion = (view: { supplierId?: number; branchId?: number }, signal?: AbortSignal) =>
  api.get<{ data: ApiStockOrderSuggestion }>("/api/stock/orders/suggestion", { query: { supplier_id: view.supplierId, branch_id: view.branchId }, signal })

/** `key` is one per send: the same key again answers with the same order. 409 `order_changed`: read the suggestion again. */
export const sendStockOrder = (key: string, body: ApiStockOrderInput) => api.post<{ data: ApiStockOrder }>("/api/stock/orders", { key, ...body })
