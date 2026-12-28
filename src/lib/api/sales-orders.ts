import { api } from "./client.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Orders (SAL-02): shapes and calls of /api/sales/orders (docs/api/sales-orders.md in the API repo). Everything is the branch of the session; amounts are in SAR. */
export type ApiSalesChannel = "counter" | "online" | "business" | "subscription"
export type ApiSalesOrderStatus = "to_pack" | "packed" | "out_for_delivery" | "delivered" | "ready_for_pickup" | "picked_up" | "invoiced" | "overdue" | "paid" | "cancelled"
export type ApiSalesOrderHow = "counter" | "pharmacy" | "delivery" | "pickup" | "credit"

/** `hidden`: this person may not see patients, so there is no name. */
export type ApiSalesOrderCustomer = ({ hidden: false } & ApiStockName) | { hidden: true; name_en: null; name_ar: null }

export type ApiSalesOrderRow = {
  no: string
  /** Null for a walk-in. */
  customer: ApiSalesOrderCustomer | null
  at: string
  channel: ApiSalesChannel
  how: ApiSalesOrderHow
  items: number
  /** With VAT, before the part of an insurer. */
  total: number
  status: ApiSalesOrderStatus
}
export type ApiSalesOrders = {
  data: ApiSalesOrderRow[]
  /** `counts` is the whole list by channel, whatever the filter; `to_pack` is the number on the tab. */
  meta: { page: number; total: number; more: boolean; counts: Record<"all" | ApiSalesChannel, number>; to_pack: number }
}
export type ApiSalesOrderFilter = { q?: string; channel?: ApiSalesChannel }

const BASE = "/api/sales/orders"

export const listSalesOrders = (query: ApiSalesOrderFilter & { page: number }, signal?: AbortSignal) => api.get<ApiSalesOrders>(BASE, { query, signal })

type Queued = { data: { id: number; status: "queued" | "ready" | "failed" } }

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * The CSV of the filter and search. The API answers with the file, or, when the list is long, with a queued export: then this asks until it is ready (two
 * minutes at most). `signal` stops the asking when the page is left.
 */
export async function exportSalesOrders(query: ApiSalesOrderFilter & { locale: "en" | "ar" }, signal: AbortSignal): Promise<Blob> {
  const first = await api.blob(`${BASE}/export`, { query, signal })
  if (!first.type.includes("json")) return first

  const { id } = (JSON.parse(await first.text()) as Queued).data
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await api.get<Queued>(`${BASE}/export/${id}`, { signal })).data
    if (status === "ready") return api.blob(`${BASE}/export/${id}/download`, { signal })
    if (status === "failed") break
  }
  throw new Error("The export was not made.")
}
