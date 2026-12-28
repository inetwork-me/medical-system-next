import type { ApiInvoiceRequestLimit } from "./billing-invoice.ts"
import { api } from "./client.ts"
import type { ApiLoyaltyTier, ApiSaleOfferType } from "./sales-offers.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Counter (SAL-01): shapes and calls of /api/sales/counter (docs/api/sales-counter.md in the API repo). Everything is the branch of the session; amounts are in SAR. */
export type ApiSalesCategory = "medicines" | "vitamins" | "diabetes" | "optical" | "skin" | "supplies"

/** A tile: a product of the stock, or a service at a branch without stock. */
export type ApiSalesItem = ApiStockName & {
  kind: "product" | "service"
  id: number
  code: string | null
  gtin: string | null
  short_en: string | null
  short_ar: string | null
  category: ApiSalesCategory | null
  /** One pack before VAT; null without a price. */
  price: number | null
  /** The packs that can be sold; null for a service. */
  stock: number | null
  low: boolean
  /** Prescription only: it cannot be sold here. */
  rx: boolean
}
export type ApiSalesItems = { data: ApiSalesItem[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiSalesLookups = {
  /** False: the counter sells services. */
  stock: boolean
  categories: ApiSalesCategory[]
  discount: ApiInvoiceRequestLimit
  /** `needed`: Treasury is on, so cash goes into a shift. `no` is the open shift of this person. */
  shift: { needed: boolean; open: boolean; no: string | null }
  /** Null until that page is on the API. */
  counts: { pharmacy: number | null; orders: number | null }
}

/** `mobile` is masked. `points` of the hospital group (SAL-08). */
export type ApiSalesCustomer = ApiStockName & { id: number; mrn: string; mobile: string | null; insurer: (ApiStockName & { class: string | null }) | null; points: { balance: number; tier: ApiLoyaltyTier } }

export type ApiSalesLineInput = { product_id: number; qty: number } | { service_id: number; qty: number }
export type ApiSalesInput = { sale_id: number | null; patient_id: number | null; /** One coupon a sale, in capitals. */ coupon: string | null; lines: ApiSalesLineInput[] }
export type ApiSalesProblem = { code: "product_gone" | "not_sold_here" | "rx_only" | "no_price" } | { code: "not_enough"; left: number }

/** `dropped`: the items changed since the discount was asked for. */
export type ApiSalesQuoteDiscount = { state: "approved" | "waiting" | "rejected" | "dropped"; percent: number | null; amount: number }
/** What the points of the customer do on this sale. `use` is null when none can be used; `to_pay` is the rest by card. */
export type ApiSalesPoints = { balance: number; tier: ApiLoyaltyTier; earns: number; use: { points: number; value: number; to_pay: number } | null }
export type ApiSalesQuote = {
  lines: { product_id: number | null; service_id: number | null; qty: number; price: number | null; total: number; offer: (ApiStockName & { id: number; type: ApiSaleOfferType }) | null; problem: ApiSalesProblem | null }[]
  items: ApiSalesItem[]
  totals: { subtotal: number; vat: number; total: number; offer: number; insurer_share: number; discount: number; to_pay: number }
  discount: ApiSalesQuoteDiscount | null
  /** `ok` is false when the code does nothing on this sale. */
  coupon: { code: string; ok: boolean } | null
  /** Null for a walk-in, and when this person may not see patients. */
  points: ApiSalesPoints | null
}

/** `open`: this person took it back and did not finish it. */
export type ApiSalesHeld = { id: number; no: string; items: number; held_at: string; open: boolean; customer: ApiStockName | null; discount: "approved" | "waiting" | "rejected" | null }
export type ApiSalesHeldOpened = { id: number; no: string; coupon: string | null; customer: ApiSalesCustomer | null; quote: ApiSalesQuote }

export type ApiSalesDiscounted = { id: number; no: string; state: "approved" | "waiting"; request_no: string }

/** `points`: all the points that fit, the rest by card. */
export type ApiSalesMethod = "card" | "cash" | "split" | "points"
export type ApiSalesPayInput = ApiSalesInput & {
  request_key: string
  method: ApiSalesMethod
  cash: number | null
  card: number | null
  /** What the screen says the customer pays: compared by the server, never used. */
  expected: number
}
export type ApiSalesPaid = { id: number; no: string; invoice_no: string; paid: number; points_earned: number }

export type ApiSalesReturnItem = ApiStockName & {
  product_id: number
  code: string
  sold: number
  left: number
  medicine: boolean
  /** The refund of one pack, of two packs and so on. */
  amounts: number[]
}
/** How a receipt was paid. The counter takes cash and card; an order can be paid the other ways too. */
type ApiSalesPaidBy = "cash" | "card" | "mada" | "applepay" | "transfer" | "cheque"
export type ApiSalesReturnable = {
  no: string
  invoice_no: string
  sold_at: string
  /** For how many days a sale can come back. */
  days: number
  too_late: boolean
  cancelled: boolean
  total: number
  customer: ApiStockName | null
  seller: ApiStockName | null
  paid_by: ApiSalesPaidBy[]
  items: ApiSalesReturnItem[]
}
export type ApiSalesReturned = { state: "requested" | "refunded"; /** Null when points paid for all of it. */ credit_note: string | null; amount: number; back_on_shelf: boolean }

export type ApiSalesCancelReason = "wrong_customer" | "paid_twice" | "wrong_items"

export type ApiSalesReceipt = {
  no: string
  invoice_no: string
  sold_at: string
  cancelled: boolean
  centre: ApiStockName & { vat: string | null; cr: string | null }
  branch: ApiStockName
  customer: (ApiStockName & { mrn: string }) | null
  seller: ApiStockName | null
  lines: (ApiStockName & { code: string | null; qty: number; price: number; vat_rate: number; total: number })[]
  /** The discount is before VAT. */
  totals: { subtotal: number; discount: number; vat: number; total: number }
  payments: { method: ApiSalesPaidBy; amount: number }[]
  /** The ZATCA payload. */
  qr: string | null
}

const BASE = "/api/sales/counter"

export const listSalesItems = (query: { q?: string; category?: ApiSalesCategory; page?: number }, signal?: AbortSignal) => api.get<ApiSalesItems>(`${BASE}/products`, { query, signal })
export const getSalesLookups = (signal?: AbortSignal) => api.get<{ data: ApiSalesLookups }>(`${BASE}/lookups`, { signal })
export const findSalesCustomers = (q: string, signal?: AbortSignal) => api.get<{ data: ApiSalesCustomer[] }>(`${BASE}/customers`, { query: { q }, signal })
export const quoteSale = (body: ApiSalesInput, signal?: AbortSignal) => api.post<{ data: ApiSalesQuote }>(`${BASE}/quote`, body, { signal })

export const listSalesHeld = (signal?: AbortSignal) => api.get<{ data: ApiSalesHeld[] }>(`${BASE}/held`, { signal })
export const holdSale = (body: ApiSalesInput & { request_key: string }) => api.post<{ data: { id: number; no: string } }>(`${BASE}/held`, body)
export const openSalesHeld = (id: number) => api.delete<{ data: ApiSalesHeldOpened }>(`${BASE}/held/${id}`, { query: { as: "open" } })
export const clearSalesHeld = (id: number) => api.delete<unknown>(`${BASE}/held/${id}`, { query: { as: "clear" } })

/** A percent, or an amount in SAR with VAT. */
export const discountSale = (body: ApiSalesInput & { request_key: string; percent?: number; amount?: number; reason: string }) => api.post<{ data: ApiSalesDiscounted }>(`${BASE}/discounts`, body)
export const paySale = (body: ApiSalesPayInput) => api.post<{ data: ApiSalesPaid }>(`${BASE}/sales`, body)

export const getSalesReturnable = (receipt: string, signal?: AbortSignal) => api.get<{ data: ApiSalesReturnable }>(`${BASE}/returns/${encodeURIComponent(receipt)}`, { signal })
export const returnSaleItem = (body: { request_key: string; receipt: string; product_id: number; qty: number; method: "cash" | "card"; expected: number }) => api.post<{ data: ApiSalesReturned }>(`${BASE}/returns`, body)

export const getSalesReceipt = (no: string) => api.get<{ data: ApiSalesReceipt }>(`/api/sales/orders/${encodeURIComponent(no)}/receipt`)
export const askSalesCancel = (no: string, body: { request_key: string; reason: ApiSalesCancelReason; details: string | null }) =>
  api.post<{ data: { request_no: string } }>(`/api/sales/orders/${encodeURIComponent(no)}/cancel-receipt`, body)
