import { api } from "./client.ts"

/** Treasury > Shifts (TRY-01): shapes and calls of /api/treasury (docs/api/treasury-shifts.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryFilter = "all" | "open" | "review" | "accepted"
export const TREASURY_FILTERS: ApiTreasuryFilter[] = ["all", "open", "review", "accepted"]

export type ApiTreasuryKind = "main" | "counter"
export type ApiTreasuryName = { name_en: string; name_ar: string | null }
export type ApiTreasuryPerson = ApiTreasuryName & { id: number }

export type ApiTreasuryRow = ApiTreasuryPerson & { code: string; kind: ApiTreasuryKind; default_float: number }
export type ApiTreasuryBankAccount = { id: number; bank_en: string; bank_ar: string; iban_last4: string }
/** What the money of a voucher is for (TRY-04): one list for the group. */
export type ApiTreasuryCategory = ApiTreasuryPerson
/** `tabs` are the numbers on the tabs: handovers that wait for a review, requests that wait, vouchers to approve, documents whose ledger entry waits. */
export type ApiTreasuryLookups = { treasuries: ApiTreasuryRow[]; bank_accounts: ApiTreasuryBankAccount[]; voucher_categories: ApiTreasuryCategory[]; tabs: { shifts: number; requests: number; vouchers: number; ledger: number } }

export type ApiTreasuryShiftStatus = "open" | "handed_over" | "returned" | "accepted"
export type ApiTreasuryPlace = ApiTreasuryName & { kind: ApiTreasuryKind; night: boolean }

/** Times are Asia/Riyadh with the offset; `difference` is null until the drawer is counted. */
export type ApiTreasuryShiftRow = {
  id: number
  no: string
  treasury: ApiTreasuryPerson & { kind: ApiTreasuryKind; deposit_time: string | null }
  night: boolean
  cashier: ApiTreasuryPerson | null
  opened_at: string
  opened_day: "today" | "yesterday" | null
  opening: number
  expected: number
  counted: number | null
  difference: number | null
  status: ApiTreasuryShiftStatus
  last_sale_at: string | null
  handed_over_at: string | null
  accepted_by: ApiTreasuryPerson | null
  accepted_at: string | null
}

export type ApiTreasuryShiftsMeta = {
  page: number
  per_page: number
  total: number
  last_page: number
  can_open: boolean
  counts: Record<ApiTreasuryFilter, number>
  tiles: {
    open: { count: number; places: ApiTreasuryPlace[] }
    closed: { count: number; accepted: number; review: number }
    review: { count: number; oldest_hours: number | null; places: ApiTreasuryPlace[] }
    difference: { net: number; short: number; over: number; over_count: number }
  }
}
export type ApiTreasuryShiftList = { data: ApiTreasuryShiftRow[]; meta: ApiTreasuryShiftsMeta }
export type ApiTreasuryShiftQuery = { filter: ApiTreasuryFilter; treasury: number | null; q: string }

export type ApiTreasuryOpenOptions = {
  counters: (ApiTreasuryPerson & { default_float: number })[]
  people: ApiTreasuryPerson[]
  main: (ApiTreasuryName & { cash: number; treasurer: ApiTreasuryPerson | null }) | null
}
export type ApiTreasuryOpenInput = { treasury_id: number; cashier_id: number; opening: number }
export type ApiTreasuryOpenedShift = ApiTreasuryShiftRow & { float_from: ApiTreasuryPerson | null; opened_by: ApiTreasuryPerson | null }

const query = (v: ApiTreasuryShiftQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const getTreasuryLookups = (signal?: AbortSignal) => api.get<{ data: ApiTreasuryLookups }>("/api/treasury/lookups", { signal })
export const listTreasuryShifts = (view: ApiTreasuryShiftQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiTreasuryShiftList>("/api/treasury/shifts", { query: { ...query(view), page }, signal })
export const getTreasuryOpenOptions = (signal?: AbortSignal) => api.get<{ data: ApiTreasuryOpenOptions }>("/api/treasury/shifts/open-options", { signal })
/** The same request sent again within a few minutes answers with the shift it opened. */
export const openTreasuryShift = (body: ApiTreasuryOpenInput) => api.post<{ data: ApiTreasuryOpenedShift }>("/api/treasury/shifts", body)
export const exportTreasuryShifts = (view: ApiTreasuryShiftQuery, locale: "en" | "ar") => api.blob("/api/treasury/shifts/export", { query: { ...query(view), locale } })
