/*
 * Pure helpers of the Library on the real session (REP-06): when a report last ran and how its schedule reads. Times are the API's
 * UTC instants shown in Riyadh time (the clinic's clock); the relative day follows the Riyadh date.
 */

const TZ = "Asia/Riyadh"
const day = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

export type LastRun = { kind: "today" | "yesterday" | "date"; time: string }

/** The Riyadh calendar day of an instant, "2026-12-20". */
export const riyadhDay = (d: Date) => day.format(d)

/** "today 08:00", "yesterday 23:00", or "date" (the caller formats the day and month). */
export function lastRunOf(iso: string, now: Date = new Date()): LastRun {
  const at = new Date(iso)
  const today = riyadhDay(now)
  const yesterday = riyadhDay(new Date(now.getTime() - 24 * 3600 * 1000))
  const d = riyadhDay(at)
  const time = clock.format(at)
  return { kind: d === today ? "today" : d === yesterday ? "yesterday" : "date", time }
}

/** A weekly schedule's day (0 = Sunday) as a weekday name in the given language. */
export function weekdayName(dayNo: number, locale: string): string {
  // 22 November 2026 is a Sunday.
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 22 + dayNo, 12)))
}
