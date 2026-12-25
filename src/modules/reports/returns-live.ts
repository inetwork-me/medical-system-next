import type { ApiOfficialReturn } from "../../lib/api/reports-returns.ts"
import { riyadhDay } from "./library-live.ts"

/*
 * Pure helpers of the Official returns page on the real session (REP-10): when a return is due, which period it names, and adding a page
 * of rows. Days are Saudi days, as the API sends them.
 */

/** Today and tomorrow stand out while the return still has to go; anything else reads as its date. */
export function dueOf(r: Pick<ApiOfficialReturn, "due_date" | "status">, now: Date = new Date()): "today" | "tomorrow" | "date" {
  if (r.status === "submitted") return "date"
  if (r.due_date === riyadhDay(now)) return "today"
  return r.due_date === riyadhDay(new Date(now.getTime() + 24 * 3600 * 1000)) ? "tomorrow" : "date"
}

/** The number in the period code: the ISO week of "2026-W47" (47), the month of "2026-11" (11), the quarter of "2026-Q4" (4). */
export const periodNumber = (code: string) => Number(code.slice(5).replace(/\D/g, ""))

/** The year in the period code (the ISO week's year for a week). */
export const periodYear = (code: string) => code.slice(0, 4)

/** Rows of a further page, without those the list already shows (a return added meanwhile moves the pages). */
export function appendReturns(have: ApiOfficialReturn[], more: ApiOfficialReturn[]): ApiOfficialReturn[] {
  const ids = new Set(have.map((r) => r.id))
  return [...have, ...more.filter((r) => !ids.has(r.id))]
}
