import { api } from "./client.ts"
import type { ApiTreasuryKind, ApiTreasuryName, ApiTreasuryPerson, ApiTreasuryShiftStatus } from "./treasury-shifts.ts"

/** Treasury > Overview (TRY-10): shapes and calls of /api/treasury/overview (docs/api/treasury-overview.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryMethod = "cash" | "mada" | "cards" | "transfer"
export type ApiTreasurySum = { amount: number; count: number }

/** A treasury of the branch and its shift: the one that takes cash, else the newest of the day. */
export type ApiTreasuryDrawer = ApiTreasuryPerson & {
  kind: ApiTreasuryKind
  expected: number
  deposit_due_at: string | null
  shift: { status: ApiTreasuryShiftStatus; cashier: ApiTreasuryPerson | null; opened_at: string; handed_over_at: string | null; last_sale_at: string | null; difference: number | null } | null
}

/** The figures of a tab that is off at the branch are null. */
export type ApiTreasuryOverview = {
  cash: { amount: number; open: number } | null
  /** `change`: percent against the same weekday of last week up to this time; null when nothing was collected then. */
  collected: { amount: number; change: number | null; methods: Record<ApiTreasuryMethod, ApiTreasurySum> }
  paid_out: ApiTreasurySum | null
  discounts: { amount: number; invoices: number; waiting: number } | null
  handovers: { count: number; difference: number; treasury: (ApiTreasuryPerson & { kind: ApiTreasuryKind }) | null } | null
  requests: { waiting: number; discounts: number; cancellations: number } | null
  vouchers: { count: number; amount: number; oldest_hours: number | null } | null
  deposit: { due: { amount: number; due_at: string; treasury_id: number; bank: ApiTreasuryName | null } | null; recorded: boolean } | null
  treasuries: { rows: ApiTreasuryDrawer[]; total: number } | null
}

export type ApiTreasuryInvoiceFilter = "all" | "unpaid" | "part" | "paid" | "discounted"
export type ApiTreasuryInvoiceState = "unpaid" | "part" | "paid" | "refunded" | "discount_asked"
export type ApiTreasuryInvoice = {
  no: string
  issued_at: string
  patient: ApiTreasuryName
  doctor: ApiTreasuryName | null
  clinic: ApiTreasuryName | null
  service: { kind: "consult" | "item" | null; name_en: string | null; name_ar: string | null }
  payer: ApiTreasuryName & { key: string; company: boolean }
  total: number
  /** What the patient paid and still owes; never the insurer's share. */
  paid: number
  left: number
  state: ApiTreasuryInvoiceState
  /** Who asked for the discount that waits, else who took the last payment. */
  by: ApiTreasuryPerson | null
}
export type ApiTreasuryInvoiceList = { data: ApiTreasuryInvoice[]; meta: { total: number; counts: { all: number; unpaid: number } } }
export type ApiTreasuryInvoiceQuery = { filter: ApiTreasuryInvoiceFilter; treasury: number | null; q: string }

const query = (v: ApiTreasuryInvoiceQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const getTreasuryOverview = (treasury: number | null, signal?: AbortSignal) =>
  api.get<{ data: ApiTreasuryOverview }>("/api/treasury/overview", { query: { treasury: treasury ?? undefined }, signal })
export const listTreasuryInvoices = (view: ApiTreasuryInvoiceQuery, signal?: AbortSignal) => api.get<ApiTreasuryInvoiceList>("/api/treasury/overview/invoices", { query: query(view), signal })
export const exportTreasuryInvoices = (view: ApiTreasuryInvoiceQuery, locale: "en" | "ar") => api.blob("/api/treasury/overview/invoices/export", { query: { ...query(view), locale } })
