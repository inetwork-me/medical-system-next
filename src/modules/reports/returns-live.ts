import type { ApiOfficialReturn, ApiReturnPage, ApiReturnSection, ApiReturnStatus } from "../../lib/api/reports-returns.ts"
import { riyadhDay } from "./library-live.ts"

/*
 * Pure helpers of the Official returns pages on the real session (REP-10, REP-11): when a return is due, which period it names, and adding a page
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

/** Steps done of Collected, Checked, Signed off, Submitted. */
export const stepsDone = (status: ApiReturnStatus): number => (status === "submitted" ? 4 : status === "signed" ? 3 : status === "collecting" ? 0 : 2)

/** Whole Saudi days until the due day; negative once it has passed. */
export const daysLeft = (due: string, now: Date = new Date()): number => Math.round((Date.parse(due) - Date.parse(riyadhDay(now))) / 86_400_000)

/** "+6%", "−2%", "0%": a change as the page prints it. */
export function signedPercent(pct: number): string {
  const n = Math.round(pct)
  return n === 0 ? "0%" : `${n > 0 ? "+" : "−"}${Math.abs(n)}%`
}

/** How many figures have a value. */
export const filledOf = (sections: Pick<ApiReturnSection, "value">[]): number => sections.filter((s) => s.value !== null).length

/** The return a Medical records page was opened from (`?from=12`), or null (a sample id, nothing). */
export const returnFrom = (raw: string | null | undefined): number | null => (raw && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null)

/** How many warnings are explained. */
export const explainedOf = (checks: Pick<ApiReturnPage["checks"][number], "note">[]): number => checks.filter((c) => c.note).length
