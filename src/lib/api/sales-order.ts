import type { ApiInvoiceRequestLimit, ApiInvoiceRequestRole } from "./billing-invoice.ts"
import { api } from "./client.ts"
import type { ApiCollectorId } from "./pharmacy-counter.ts"
import type { ApiSalesChannel, ApiSalesOrderHow, ApiSalesOrderStatus } from "./sales-orders.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > one order (SAL-03): shapes and calls of /api/sales/orders/{no} (docs/api/sales-order.md in the API repo). An order of another branch is a 404; amounts are in SAR. */
export type ApiSalesStep = { key: "paid" | "packing" | "out" | "delivered" | "ready" | "picked_up" | "ordered" | "invoiced" | "settled"; done: boolean; at: string | null }

/** `hidden`: a medicine on a prescription this person may not see. `amount` is with VAT. */
export type ApiSalesOrderLine = { id: number; qty: number; shelf: string | null; amount: number; picked: boolean } & (({ hidden: false } & ApiStockName) | { hidden: true; name_en: null; name_ar: null })

export type ApiSalesOrderPerson =
  | ({ kind: "patient"; hidden: false; sex: "male" | "female"; mrn: string; mobile: string | null; orders: number } & ApiStockName)
  | { kind: "patient"; hidden: true; name_en: null; name_ar: null }
  /** No name before its invoice is made. */
  | { kind: "business"; hidden: false; name_en: string | null; name_ar: string | null }

export type ApiSalesDeliverer = ApiStockName & { id: number; kind: "own" | "courier" }

export type ApiSalesOrder = {
  no: string
  status: ApiSalesOrderStatus
  channel: ApiSalesChannel
  how: ApiSalesOrderHow
  at: string
  steps: ApiSalesStep[]
  /** Only while it is still to come today. */
  promised_by: string | null
  lines: ApiSalesOrderLine[]
  items: number
  /** All but `total` only for an online order. `delivery` 0 is free. */
  totals: { total: number; items: number | null; coupon: number | null; delivery: number | null }
  paid_with: ("cash" | "mada" | "card" | "applepay" | "transfer")[]
  cashier: (ApiStockName & { shift: string }) | null
  /** Null for a walk-in. */
  customer: ApiSalesOrderPerson | null
  /** Null when it is handed over at the counter. */
  delivery: { how: "delivery" | "pickup"; address: string | null; slot_from: string | null; slot_to: string | null; driver: ApiSalesDeliverer | null; cold: boolean } | null
  invoice: { amount: number; due_days: number | null; late_days: number | null } | null
  refunded: number | null
  /** The request to cancel its receipt, waiting or approved. */
  receipt_request: { no: string; approved: boolean } | null
  cancel_waiting: boolean
  can: {
    act: boolean
    /** False for an order with a prescription when this person is no pharmacist. */
    pack: boolean
    cancel: boolean
    reprint: (ApiInvoiceRequestLimit & { printed: number; next: number; waiting: string | null; approved: boolean }) | null
    /** A sale of the Pharmacy counter: its copy is not built yet. */
    reprint_later: boolean
  }
}

export type ApiSalesOrderMove = {
  to: "packed" | "out_for_delivery" | "delivered" | "picked_up"
  deliverer_id?: number
  override_keys?: string[]
  override_reason?: string | null
  collector?: { id_type: ApiCollectorId; last4: string } | null
}
export type ApiSalesOrderCancelReason = "asked" | "out_of_stock" | "other"
export type ApiSalesOrderCancelled = { state: "cancelled" | "requested"; amount: number; method: ApiSalesOrder["paid_with"][number] | null; credit_note: string | null; order: ApiSalesOrder }
export type ApiSalesReprintReason = "patient" | "lost" | "insurer"
/** `copy` is null when the copy waits for approval. */
export type ApiSalesReprinted = { copy: number | null; next: number; request_no: string; waits_for: ApiInvoiceRequestRole | null; order: ApiSalesOrder }

const at = (no: string) => `/api/sales/orders/${encodeURIComponent(no)}`

export const getSalesOrder = (no: string, signal?: AbortSignal) => api.get<{ data: ApiSalesOrder }>(at(no), { signal })
export const listSalesDeliverers = (signal?: AbortSignal) => api.get<{ data: ApiSalesDeliverer[] }>("/api/sales/deliverers", { signal })
export const tickSalesOrder = (no: string, ticks: { line_id: number; picked: boolean }[]) => api.put<{ data: { picked: number[] } }>(`${at(no)}/picks`, { ticks })
export const moveSalesOrder = (no: string, body: ApiSalesOrderMove & { request_key: string }) => api.post<{ data: ApiSalesOrder }>(`${at(no)}/status`, body)
export const cancelSalesOrder = (no: string, body: { request_key: string; reason: ApiSalesOrderCancelReason }) => api.post<{ data: ApiSalesOrderCancelled }>(`${at(no)}/cancel`, body)
export const reprintSalesOrder = (no: string, body: { request_key: string; reason: ApiSalesReprintReason }) => api.post<{ data: ApiSalesReprinted }>(`${at(no)}/reprints`, body)
