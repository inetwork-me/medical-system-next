import { api } from "./client.ts"
import type { ApiTreasuryPerson, ApiTreasuryShiftRow } from "./treasury-shifts.ts"

/** Treasury > Handover (TRY-02): shapes and calls of /api/treasury/shifts/{no} (docs/api/treasury-shift.md in the API repo). Every amount is an integer in halalas. */
export type ApiTreasuryOutcome = "charge" | "write_off" | "look_into"
export type ApiTreasuryLine = { count: number; amount: number }
/** `ref` is the number of the document the cash was paid out for, when it has one. */
export type ApiTreasuryOut = { id: number; kind: string; ref: string | null; amount: number }
export type ApiTreasuryOuts = { data: ApiTreasuryOut[]; page: number; last_page: number; total: number }
/** `value` is a note in halalas; 1 is the line "SAR 1 and coins", whose `qty` is its amount in halalas. */
export type ApiTreasuryCountLine = { value: number; qty: number; amount: number }
export type ApiTreasuryShiftNote = { id: number; text: string; by: ApiTreasuryPerson | null; at: string }

export type ApiTreasuryHandover = ApiTreasuryShiftRow & {
  float_from: ApiTreasuryPerson | null
  opened_by: ApiTreasuryPerson | null
  lines: Record<"opening" | "sales" | "invoices" | "receipts" | "out", ApiTreasuryLine>
  outs: ApiTreasuryOuts
  cards: ApiTreasuryLine
  count: { by: ApiTreasuryPerson | null; at: string; lines: ApiTreasuryCountLine[] } | null
  cashier_note: string | null
  review_note: string | null
  outcome: ApiTreasuryOutcome | null
  returned_by: ApiTreasuryPerson | null
  return_reason: string | null
  notes: ApiTreasuryShiftNote[]
  /** The difference above which the cashier writes a note; null is never. */
  note_over: number | null
  /** Who reviews the count; null when that is the cashier of this shift. */
  reviewer: ApiTreasuryPerson | null
  can: { hand_over: boolean; accept: boolean; return: boolean; note: boolean; write_off: boolean }
}

/** `notes`: note value in halalas => how many. A line that was not typed is left out. `expected` is the expected cash on the screen. */
export type ApiTreasuryCountInput = { notes: Record<string, number>; coins: number | null; note: string | null; expected: number }
export type ApiTreasuryAcceptInput = { counted: number; outcome: ApiTreasuryOutcome | null; note: string | null }

const path = (no: string) => `/api/treasury/shifts/${encodeURIComponent(no)}`
type Reply = { data: ApiTreasuryHandover }

export const getTreasuryShift = (no: string, signal?: AbortSignal) => api.get<Reply>(path(no), { signal })
export const getTreasuryPaymentsOut = (no: string, page: number, signal?: AbortSignal) => api.get<ApiTreasuryOuts>(`${path(no)}/payments-out`, { query: { page }, signal })
/** Each write answers with the page; the same request sent again changes nothing. */
export const handOverTreasuryShift = (no: string, body: ApiTreasuryCountInput) => api.post<Reply>(`${path(no)}/hand-over`, body)
export const acceptTreasuryShift = (no: string, body: ApiTreasuryAcceptInput) => api.post<Reply>(`${path(no)}/accept`, body)
export const returnTreasuryShift = (no: string, text: string) => api.post<Reply>(`${path(no)}/return`, { text })
export const addTreasuryShiftNote = (no: string, text: string) => api.post<Reply>(`${path(no)}/notes`, { text })
