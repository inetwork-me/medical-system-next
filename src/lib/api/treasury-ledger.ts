import { api } from "./client.ts"
import type { ApiTreasuryName, ApiTreasuryPerson } from "./treasury-shifts.ts"

/** Treasury > Ledger (TRY-08): shapes and calls of /api/treasury/ledger (docs/api/treasury-ledger.md in the API repo). Every amount is an integer in halalas; a balance is signed, debit +. */
export type ApiTreasuryLedgerFilter = "all" | "debit" | "credit" | "manual"
export type ApiTreasuryLedgerSource = "shift" | "invoice" | "payment" | "refund" | "voucher" | "receipt" | "deposit" | "custody" | "sale" | "stock" | "manual" | "opening" | "reversal" | "discount"
export type ApiTreasuryLedgerStatus = "pending" | "posted" | "reversed" | "rejected"
export type ApiTreasuryLedgerManualType = "adjustment" | "opening" | "accrual" | "correction"
export type ApiTreasuryLedgerLang = "ar" | "en" | "both"

export type ApiTreasuryLedgerAccount = {
  id: number
  code: string
  name_en: string
  name_ar: string
  short_en: string | null
  short_ar: string | null
  type: "asset" | "liability" | "equity" | "revenue" | "expense"
  kind_en: string
  kind_ar: string
  normal_side: "debit" | "credit"
  chip: boolean
  active: boolean
}
export type ApiTreasuryLedgerCentre = { id: number; code: string; name_en: string; name_ar: string; active: boolean }
/** Every account and cost centre, inactive ones too, because old entries name them. */
export type ApiTreasuryLedgerChart = { accounts: ApiTreasuryLedgerAccount[]; centres: ApiTreasuryLedgerCentre[] }

export type ApiTreasuryLedgerMonth = { month: string; status: "open" | "closed" }

type EntryShort = {
  id: number
  no: string
  date: string
  description_en: string
  description_ar: string
  source: ApiTreasuryLedgerSource
  ref: string | null
  status: ApiTreasuryLedgerStatus
  /** Null when no person did it: the system posted a document. */
  by: ApiTreasuryPerson | null
  approved_by: ApiTreasuryPerson | null
  caption_en: string | null
  caption_ar: string | null
  /** The number of the entry this one reverses, and of the one that reversed it. */
  reversal_of: string | null
  reversed_by: string | null
}
export type ApiTreasuryLedgerRow = EntryShort & { debit: number; credit: number; balance: number }
export type ApiTreasuryLedgerMeta = {
  account: string
  period: string
  /** Oldest first. */
  months: ApiTreasuryLedgerMonth[]
  total: number
  /** Send it as `after` for the next rows; null at the end. */
  next: number | null
  needs_posting: number
  pending: { count: number; rows: { id: number; no: string; description_en: string; description_ar: string; amount: number }[] }
  /** The whole month, whatever the filter. `cash_count` is null when there is no count to compare with. */
  figures: { opening: number; debit: number; credit: number; entries: number; debits: number; credits: number; manual: number; closing: number; cash_count: number | null }
}
export type ApiTreasuryLedgerPage = { data: ApiTreasuryLedgerRow[]; meta: ApiTreasuryLedgerMeta }
export type ApiTreasuryLedgerQuery = { account: string | null; period: string | null; filter: ApiTreasuryLedgerFilter; search: string }

export type ApiTreasuryLedgerLine = { account_code: string; cost_centre: string | null; debit: number; credit: number }
export type ApiTreasuryLedgerEntry = EntryShort & {
  period: string
  type: ApiTreasuryLedgerManualType | null
  amount: number
  posted_at: string | null
  reason: string | null
  /** The date of the document, when it arrived after its month was closed. */
  late_from: string | null
  mine: boolean
  can_decide: boolean
  can_reverse: boolean
  lines: ApiTreasuryLedgerLine[]
}
export type ApiTreasuryLedgerEntryInput = { date: string; type: ApiTreasuryLedgerManualType; description: string; save_key: string; lines: ApiTreasuryLedgerLine[] }

export type ApiTreasuryLedgerExportInput = { accounts: string[]; period: string; format: "pdf" | "csv"; language: ApiTreasuryLedgerLang } | { entry_id: number; language: "ar" | "en" }
export type ApiTreasuryLedgerPrintRow = { date: string; no: string; ref: string | null; description_en: string; description_ar: string; cost_centre: string | null; debit: number; credit: number; balance: number }
export type ApiTreasuryLedgerPrintAccount = { code: string; opening: number; debit: number; credit: number; closing: number; rows: ApiTreasuryLedgerPrintRow[] }
export type ApiTreasuryLedgerPrint = {
  organisation: { name_en: string; name_ar: string; cr: string; vat: string; email: string }
  prepared_by: ApiTreasuryName
  /** Who closed the month; null while it is open. */
  reviewed_by: ApiTreasuryName | null
  /** Not on the print of one entry. */
  accounts?: ApiTreasuryLedgerPrintAccount[]
}
/** `print` is null for a CSV: the queue writes it. */
export type ApiTreasuryLedgerExported = { code: string; status: "queued" | "ready"; rows: number | null; print: ApiTreasuryLedgerPrint | null }
export type ApiTreasuryLedgerVerified = { code: string; accounts: string[]; month: string; format: "pdf" | "csv"; by: { name_en: string | null; name_ar: string | null }; at: string; matches: boolean }

const ROOT = "/api/treasury/ledger"
type One = { data: ApiTreasuryLedgerEntry }

export const getTreasuryLedger = (view: ApiTreasuryLedgerQuery, after: number | null, signal?: AbortSignal) =>
  api.get<ApiTreasuryLedgerPage>(ROOT, {
    query: { account: view.account ?? undefined, period: view.period ?? undefined, filter: view.filter === "all" ? undefined : view.filter, search: view.search || undefined, after: after ?? undefined },
    signal,
  })
export const getTreasuryLedgerChart = (signal?: AbortSignal) => api.get<{ data: ApiTreasuryLedgerChart }>(`${ROOT}/lookups`, { signal })
export const getTreasuryLedgerEntry = (id: number, signal?: AbortSignal) => api.get<One>(`${ROOT}/entries/${id}`, { signal })
export const sendTreasuryLedgerEntry = (body: ApiTreasuryLedgerEntryInput) => api.post<One>(`${ROOT}/entries`, body)
export const approveTreasuryLedgerEntry = (id: number) => api.post<One>(`${ROOT}/entries/${id}/approve`, {})
export const rejectTreasuryLedgerEntry = (id: number, reason: string) => api.post<One>(`${ROOT}/entries/${id}/reject`, { reason })
export const reverseTreasuryLedgerEntry = (id: number, reason: string) => api.post<One>(`${ROOT}/entries/${id}/reverse`, { reason })
export const retryTreasuryLedger = () => api.post<{ data: { posted: number; waiting: number; queued: number } }>(`${ROOT}/retry`, {})
export const closeTreasuryLedgerMonth = (month: string) => api.post<{ data: { months: ApiTreasuryLedgerMonth[] } }>(`${ROOT}/periods/${month}/close`, {})
export const exportTreasuryLedger = (body: ApiTreasuryLedgerExportInput) => api.post<{ data: ApiTreasuryLedgerExported }>(`${ROOT}/exports`, body)
export const verifyTreasuryLedgerExport = (code: string) => api.get<{ data: ApiTreasuryLedgerVerified | null }>(`${ROOT}/exports/verify`, { query: { code } })
