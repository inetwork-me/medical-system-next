import { api } from "./client.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Business accounts (SAL-06): shapes and calls of /api/sales/accounts (docs/api/sales-accounts.md in the API repo). An account belongs to the group; amounts are in SAR. */
export type ApiSalesAccountState = "good" | "near" | "overdue" | "inactive"
export type ApiSalesPaysBy = "bank" | "card" | "cheque"
export type ApiSalesPriceList = ApiStockName & { id: number }

export type ApiSalesAccount = ApiStockName & {
  id: number
  /** What they buy; null when nobody wrote it. */
  about_en: string | null
  about_ar: string | null
  /** Null on a company added in Billing before business accounts. */
  cr_number: string | null
  /** Null when the company is not registered for VAT. */
  vat_number: string | null
  price_list: ApiSalesPriceList | null
  credit_limit: number
  pay_days: number
  pays_by: ApiSalesPaysBy
  /** Days, "2027-12-31". */
  contract_until: string | null
  customer_since: string | null
  /** What they still owe on their issued invoices. */
  owed: number
  /** What is past its last day, and how long the oldest of it is. */
  late: { amount: number; days: number } | null
  state: ApiSalesAccountState
  active: boolean
  /** True with a quote, an invoice or a balance: it can be deactivated, not deleted. */
  used: boolean
  /** The numbers of the quotes they have and can still answer. */
  open_quotes: string[]
}

export type ApiSalesAccountList = {
  data: ApiSalesAccount[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    /** The whole group. */
    tiles: { accounts: number; owed: number; overdue: { amount: number; accounts: number }; open_quotes: number }
  }
}

export type ApiSalesAccountLookups = { price_lists: ApiSalesPriceList[]; pay_days: number[]; pays_by: ApiSalesPaysBy[] }

export type ApiSalesAccountInput = { name: string; cr_number: string; vat_number: string | null; price_list_id: number; credit_limit: number; pay_days: number }

type One = { data: ApiSalesAccount }

export const listSalesAccounts = (page: number, signal?: AbortSignal) => api.get<ApiSalesAccountList>("/api/sales/accounts", { query: { page }, signal })

export const getSalesAccountLookups = (signal?: AbortSignal) => api.get<{ data: ApiSalesAccountLookups }>("/api/sales/accounts/lookups", { signal })

/** 422 `cr_taken` and `name_taken` name the account that has it (`takenBy`). The same key sent again adds nothing. */
export const addSalesAccount = (input: ApiSalesAccountInput & { request_key: string }) => api.post<One>("/api/sales/accounts", input)

export const updateSalesAccount = (id: number, input: ApiSalesAccountInput & { pays_by: ApiSalesPaysBy; contract_until: string | null }) => api.put<One>(`/api/sales/accounts/${id}`, input)

/** `cancelQuotes` also cancels their open quotes. */
export const deactivateSalesAccount = (id: number, cancelQuotes: boolean) => api.post<One>(`/api/sales/accounts/${id}/deactivate`, { cancel_quotes: cancelQuotes })

export const reactivateSalesAccount = (id: number) => api.post<One>(`/api/sales/accounts/${id}/reactivate`)

/** 422 `account_used` when it has a quote, an invoice or a balance by now. */
export const deleteSalesAccount = (id: number) => api.delete<{ data: null }>(`/api/sales/accounts/${id}`)
