import { api } from "./client.ts"
import type { ApiTreasuryKind, ApiTreasuryName, ApiTreasuryPerson } from "./treasury-shifts.ts"

/** Treasury > Custody (TRY-06): shapes and calls of /api/treasury/custody (docs/api/treasury-custody.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryCustodyFilter = "all" | "open" | "overdue" | "settled"
/** `overdue`: its day passed; `due`: by the end of this week. Worked out by the server. */
export type ApiTreasuryCustodyStatus = "open" | "due" | "overdue" | "settled"
/** The person who holds the cash, with their job as Settings names it. */
export type ApiTreasuryCustodyPerson = ApiTreasuryPerson & { role: ApiTreasuryName | null }

/** Days are Asia/Riyadh. */
export type ApiTreasuryCustody = {
  id: number
  no: string
  person: ApiTreasuryCustodyPerson
  purpose: string
  treasury: ApiTreasuryPerson & { kind: ApiTreasuryKind }
  given: number
  spent: number
  left: number
  given_on: string
  due_on: string
  settled_on: string | null
  status: ApiTreasuryCustodyStatus
  days_late: number
  /** Settlements so far; sent back with the next one, so one made in between is noticed. */
  rounds: number
  receipts: { id: number; name: string }[]
  can_settle: boolean
}

export type ApiTreasuryCustodyMeta = {
  page: number
  per_page: number
  total: number
  last_page: number
  counts: Record<ApiTreasuryCustodyFilter, number>
  tiles: {
    open: { amount: number; people: number; roles: ApiTreasuryName[] }
    due: { count: number; amount: number; first_on: string | null }
    overdue: { count: number; amount: number; days_late: number }
    settled: { count: number; amount: number }
  }
}
export type ApiTreasuryCustodyList = { data: ApiTreasuryCustody[]; meta: ApiTreasuryCustodyMeta }
export type ApiTreasuryCustodyQuery = { filter: ApiTreasuryCustodyFilter; treasury: number | null; q: string }

/** `save_key` is one UUID per save, so the same save sent again answers with the custody it made. */
export type ApiTreasuryCustodyInput = { user_id: number; amount: number; purpose: string; due_on: string; treasury_id: number; save_key: string }
export type ApiTreasuryCustodyRest = "returned" | "keep"
/** `rest` is what happens to the cash that is left; null when nothing is. */
export type ApiTreasuryCustodySettleInput = { spent: number; rest: ApiTreasuryCustodyRest | null; note: string | null; rounds: number; save_key: string }
export type ApiTreasuryCustodySettled = { data: ApiTreasuryCustody; settlement: { spent: number; returned: number; kept: number } }

const query = (v: ApiTreasuryCustodyQuery) => ({ filter: v.filter === "all" ? undefined : v.filter, treasury: v.treasury ?? undefined, q: v.q || undefined })

export const listTreasuryCustody = (view: ApiTreasuryCustodyQuery, page: number, signal?: AbortSignal) =>
  api.get<ApiTreasuryCustodyList>("/api/treasury/custody", { query: { ...query(view), page }, signal })
/** Active staff of the branch, the first 20 by name. */
export const listTreasuryPeople = (q: string, signal?: AbortSignal) => api.get<{ data: ApiTreasuryCustodyPerson[] }>("/api/treasury/people", { query: { q: q || undefined }, signal })
export const giveTreasuryCustody = (input: ApiTreasuryCustodyInput) => api.post<{ data: ApiTreasuryCustody }>("/api/treasury/custody", input)
export function settleTreasuryCustody(id: number, input: ApiTreasuryCustodySettleInput, receipts: File[]) {
  const body = new FormData()
  for (const [key, value] of Object.entries(input)) if (value !== null) body.append(key, String(value))
  for (const file of receipts) body.append("receipts[]", file)
  return api.post<ApiTreasuryCustodySettled>(`/api/treasury/custody/${id}/settle`, body)
}
export const getTreasuryCustodyReceipt = (id: number, file: number) => api.blob(`/api/treasury/custody/${id}/receipts/${file}`)
export const exportTreasuryCustody = (view: ApiTreasuryCustodyQuery, locale: "en" | "ar") => api.blob("/api/treasury/custody/export", { query: { ...query(view), locale } })
