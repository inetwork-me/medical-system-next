import { api } from "./client.ts"
import type { ApiTreasuryBankAccount, ApiTreasuryKind, ApiTreasuryPerson } from "./treasury-shifts.ts"

/** Treasury > Deposits (TRY-05): shapes and calls of /api/treasury/deposits (docs/api/treasury-deposits.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryDepositStatus = "due" | "in_transit" | "confirmed"
export type ApiTreasuryDepositFilter = "all" | ApiTreasuryDepositStatus
type Place = ApiTreasuryPerson & { kind: ApiTreasuryKind }

/** Times are Asia/Riyadh with the offset. `can_confirm` is worked out by the server for the person who reads. */
export type ApiTreasuryDeposit = {
  id: number
  no: string
  status: ApiTreasuryDepositStatus
  amount: number
  treasury: Place
  bank_account: ApiTreasuryBankAccount | null
  slip_no: string | null
  has_slip: boolean
  due_at: string | null
  recorded_by: ApiTreasuryPerson | null
  recorded_at: string | null
  recorded_today: boolean
  /** A due one only: who accepted the last counted drawer, and when. */
  counted: { by: ApiTreasuryPerson | null; at: string } | null
  bank_ref: string | null
  confirmed_by: ApiTreasuryPerson | null
  confirmed_at: string | null
  can_confirm: boolean
}

export type ApiTreasuryDepositsMeta = {
  page: number
  per_page: number
  total: number
  last_page: number
  counts: Record<ApiTreasuryDepositFilter, number>
  tiles: {
    due: { amount: number; due_at: string | null; treasury: Place | null } | null
    week: { amount: number; count: number; in_transit: number }
    in_transit: { amount: number; count: number; oldest_at: string | null }
  }
}
export type ApiTreasuryDepositList = { data: ApiTreasuryDeposit[]; meta: ApiTreasuryDepositsMeta }
export type ApiTreasuryDepositQuery = { filter: ApiTreasuryDepositFilter; treasury: number | null; q: string }

/** What the bank gave. A slip number is used once per account, so the same save sent again answers with the deposit it made. */
export type ApiTreasuryDepositSlip = { bank_account_id: number; slip_no: string }
/** A new deposit; a due one already has its treasury and amount. */
export type ApiTreasuryDepositInput = ApiTreasuryDepositSlip & { treasury_id: number; amount: number }

const query = (v: ApiTreasuryDepositQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })
const form = (fields: Record<string, string | number>, slip: File | null) => {
  const body = new FormData()
  for (const [key, value] of Object.entries(fields)) body.append(key, String(value))
  if (slip) body.append("slip", slip)
  return body
}

export const listTreasuryDeposits = (view: ApiTreasuryDepositQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiTreasuryDepositList>("/api/treasury/deposits", { query: { ...query(view), page }, signal })
export const createTreasuryDeposit = (input: ApiTreasuryDepositInput, slip: File | null) => api.post<{ data: ApiTreasuryDeposit }>("/api/treasury/deposits", form(input, slip))
export const recordTreasuryDeposit = (id: number, input: ApiTreasuryDepositSlip, slip: File | null) => api.post<{ data: ApiTreasuryDeposit }>(`/api/treasury/deposits/${id}/record`, form(input, slip))
export const confirmTreasuryDeposit = (id: number, bankRef: string) => api.post<{ data: ApiTreasuryDeposit }>(`/api/treasury/deposits/${id}/confirm`, { bank_ref: bankRef })
export const downloadTreasuryDepositSlip = (id: number) => api.blob(`/api/treasury/deposits/${id}/slip`)
export const exportTreasuryDeposits = (view: ApiTreasuryDepositQuery, locale: "en" | "ar") => api.blob("/api/treasury/deposits/export", { query: { ...query(view), locale } })
