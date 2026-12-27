import { api } from "./client.ts"
import type { ApiSalesAccount } from "./sales-accounts.ts"
import type { ApiSalesOrderStatus } from "./sales-orders.ts"
import type { ApiStockName } from "./stock-products.ts"
import type { ApiTreasuryApproverRole } from "./treasury-vouchers.ts"

/** Sales > Business accounts > one account (SAL-07): shapes and calls of /api/sales/accounts/{id} and /api/sales/quotes (docs/api/sales-account.md in the API repo). Amounts are in SAR, days are "2026-12-31". */

/** `p:<product>` or `s:<service code>`. `list` is the price on their price list, `theirs` what they pay. */
export type ApiAccountPrice = ApiStockName & { key: string; list: number; theirs: number }
export type ApiAccountPrices = { rows: ApiAccountPrice[]; total: number; under_pct: number }

export type ApiAccountQuoteStatus = "draft" | "approval" | "waiting" | "accepted" | "declined" | "expired" | "cancelled"
export type ApiAccountQuoteRow = {
  kind: "quote"
  no: string
  name: string
  total: number
  date: string
  status: ApiAccountQuoteStatus
  version: number
  /** The version that sending it now makes. */
  next_version: number
  /** Goes back with a change: 409 `quote_changed` when somebody else was first. */
  revision: number
  /** Why Treasury did not approve its discount. */
  reject_reason: string | null
}
/** `here`: an order of the branch of this session, the only ones with a page. */
export type ApiAccountOrderRow = { kind: "order"; no: string; total: number; date: string; status: ApiSalesOrderStatus; here: boolean }
export type ApiAccountActivityRow = ApiAccountQuoteRow | ApiAccountOrderRow
export type ApiAccountActivity = { rows: ApiAccountActivityRow[]; total: number }

export type ApiAccountContact = { id: number; name: string; role: string | null; email: string | null; mobile: string | null }

export type ApiSalesAccountPage = ApiSalesAccount & {
  /** Why new orders on credit are refused now. */
  blocked: "overdue" | "limit" | null
  prices: ApiAccountPrices
  activity: ApiAccountActivity
  /** Null for a person who neither makes quotes nor manages accounts. */
  contacts: ApiAccountContact[] | null
  /** How far under their prices this person sends a quote alone, in percent; a null limit is no limit. Null for a person who makes no quotes. */
  discount: { limit: number | null } | null
}

/** Who sells and who buys, as the papers name them. */
export type ApiAccountParty = ApiStockName & { cr_number: string | null; vat_number: string | null }

export type ApiAccountStatementRow = {
  kind: "invoice" | "credit_note" | "payment" | "refund"
  no: string
  on: string
  due_on: string | null
  charged: number
  paid: number
  /** What they owe after it. */
  owed: number
}
export type ApiAccountStatement = {
  account: ApiAccountParty & { id: number }
  seller: ApiAccountParty
  from: string
  to: string
  opening: number
  rows: ApiAccountStatementRow[]
  closing: number
  /** Older moves of the period that are inside `opening`. */
  folded: number
}

/** `theirs` is on their own prices, `service` and `product` are the rest of the catalogue. */
export type ApiAccountItem = ApiStockName & { key: string; kind: "theirs" | "service" | "product"; list: number; theirs: number; vat_rate: number }

export type ApiAccountQuoteUnit = "each" | "person" | "day" | "visit"
export type ApiAccountQuoteExtra = { kind: "amount" | "pct"; value: number }
/** `key` is null on a line of their own words. */
export type ApiAccountQuoteLine = ApiStockName & {
  key: string | null
  unit: ApiAccountQuoteUnit | null
  qty: number
  price: number
  list: number | null
  theirs: number | null
  vat_rate: number
  net: number
  vat: number
}
export type ApiAccountQuote = ApiAccountQuoteRow & {
  shown_version: number
  versions: { version: number; sent_at: string; total: number }[]
  valid_days: number
  valid_until: string | null
  extra: ApiAccountQuoteExtra
  notes: string | null
  sent_at: string | null
  cancel_reason: string | null
  totals: { subtotal: number; discount: number; vat: number; total: number }
  lines: ApiAccountQuoteLine[]
  account: ApiAccountParty & { id: number; active: boolean; pay_days: number }
  seller: ApiAccountParty
}

export type ApiAccountQuoteInput = {
  send: boolean
  name: string
  valid_days: number
  notes: string | null
  extra: ApiAccountQuoteExtra
  lines: ({ key: string; qty: number; price: number } | { text: string; unit: ApiAccountQuoteUnit; vat: boolean; qty: number; price: number })[]
}
/** `waits_for` is who has to approve its discount before it is sent. */
export type ApiAccountQuoteSaved = { quote: ApiAccountQuoteRow; waits_for: ApiTreasuryApproverRole | null }

type One<T> = { data: T }
const quoteUrl = (no: string) => `/api/sales/quotes/${encodeURIComponent(no)}`

export const getSalesAccount = (id: string, signal?: AbortSignal) => api.get<One<ApiSalesAccountPage>>(`/api/sales/accounts/${encodeURIComponent(id)}`, { signal })

/** The next 20 quotes and orders after the ones on the screen. */
export const listAccountActivity = (id: number, offset: number, signal?: AbortSignal) => api.get<One<ApiAccountActivity>>(`/api/sales/accounts/${id}/activity`, { query: { offset }, signal })

/** 20 prices a page. */
export const listAccountPrices = (id: number, page: number, signal?: AbortSignal) => api.get<One<ApiAccountPrices>>(`/api/sales/accounts/${id}/prices`, { query: { page }, signal })

/** 422 `item_not_on_list` and `over_list_price`. The answer is the first page. */
export const saveAccountPrices = (id: number, prices: { key: string; price: number }[]) => api.put<One<ApiAccountPrices>>(`/api/sales/accounts/${id}/prices`, { prices })

/** From the first day of the month before last until today. Opening it is logged. */
export const getAccountStatement = (id: number, signal?: AbortSignal) => api.get<One<ApiAccountStatement>>(`/api/sales/accounts/${id}/statement`, { signal })

/** Eight items at most. */
export const findAccountItems = (id: number, q: string, signal?: AbortSignal) => api.get<One<ApiAccountItem[]>>(`/api/sales/accounts/${id}/catalogue`, { query: { q }, signal })

/** The same key sent again makes no second quote. 422 `account_inactive`, `item_gone` and `rx_only` (with the line). */
export const addAccountQuote = (id: number, input: ApiAccountQuoteInput & { request_key: string }) => api.post<One<ApiAccountQuoteSaved>>(`/api/sales/accounts/${id}/quotes`, input)

export const updateAccountQuote = (no: string, input: ApiAccountQuoteInput & { request_key: string; revision: number }) => api.put<One<ApiAccountQuoteSaved>>(quoteUrl(no), input)

export const getAccountQuote = (no: string, signal?: AbortSignal) => api.get<One<ApiAccountQuote>>(quoteUrl(no), { signal })

export const duplicateAccountQuote = (no: string, request_key: string) => api.post<One<ApiAccountQuoteSaved>>(`${quoteUrl(no)}/duplicate`, { request_key })

export const cancelAccountQuote = (no: string, reason: string) => api.post<One<ApiAccountQuoteRow>>(`${quoteUrl(no)}/cancel`, { reason })

/** Makes one order at the branch of the session. 409 `quote_changed`, `quote_not_waiting`; 422 `credit_blocked`, `account_inactive`, `item_gone`, `rx_only`. */
export const acceptAccountQuote = (no: string, input: { version: number; address: string | null; date: string | null }) =>
  api.post<One<{ quote: ApiAccountQuoteRow; order: string }>>(`${quoteUrl(no)}/answer`, { answer: "accepted", ...input })

export const declineAccountQuote = (no: string) => api.post<One<ApiAccountQuoteRow>>(`${quoteUrl(no)}/answer`, { answer: "declined" })
