import type { ApiReportScheduleRow, ApiSchedulePerson } from "../../lib/api/reports-schedules.ts"
import { riyadhDay } from "./library-live.ts"

/*
 * Pure helpers of the Schedules page on the real session (REP-09): how the next send reads, which person a typed name or email adds,
 * and which text a refused save shows. Instants are the API's UTC times, shown in Riyadh time.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

/** The next send: today, tomorrow or a date, by the Riyadh calendar, with its Riyadh time. */
export function nextSendOf(iso: string, now: Date = new Date()): { kind: "today" | "tomorrow" | "date"; day: string; time: string } {
  const at = new Date(iso)
  const day = riyadhDay(at)
  const kind = day === riyadhDay(now) ? "today" : day === riyadhDay(new Date(now.getTime() + 24 * 3600 * 1000)) ? "tomorrow" : "date"
  return { kind, day, time: clock.format(at) }
}

/** Rows of a further page, without those the list already shows (a schedule added meanwhile moves the pages). */
export function appendRows(have: ApiReportScheduleRow[], more: ApiReportScheduleRow[]): ApiReportScheduleRow[] {
  const ids = new Set(have.map((r) => r.id))
  return [...have, ...more.filter((r) => !ids.has(r.id))]
}

/**
 * Enter in "Add someone": the person the search found first who is not on the list yet, or why nobody is added. Only staff with an
 * account can be added (D205), so an email nobody has is refused.
 */
export function pickTyped(typed: string, found: ApiSchedulePerson[], onList: number[]): { add: ApiSchedulePerson } | { error: "already" | "staffOnly" | "addError" } {
  const email = EMAIL.test(typed.trim())
  // An exact address comes first in the answer: when that person is on the list, nobody else is meant.
  const free = found.filter((p) => !onList.includes(p.id))
  if (found.length && (!free.length || (email && free[0] !== found[0]))) return { error: "already" }
  if (free.length) return { add: free[0] }
  return { error: email ? "staffOnly" : "addError" }
}

/** What a refused save says, from the API's field errors; null for anything else. */
export function saveProblem(errors: Record<string, string[]> | undefined): "taken" | "gone" | "bounced" | null {
  const keys = Object.keys(errors ?? {})
  if (keys.includes("target")) return "taken"
  if (keys.includes("bounced")) return "bounced"
  if (keys.some((k) => k.startsWith("recipients."))) return "gone"
  return null
}
