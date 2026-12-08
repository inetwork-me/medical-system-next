import type { ApiScheduleCell } from "@/lib/api"

const part = (hhmm: string) => (hhmm.endsWith(":00") ? hhmm.slice(0, 2) : hhmm)

/** "08-16" for a day's shifts: the first start to the last end, whole hours without minutes. Empty when there is no shift. */
export function hoursText(shifts: ApiScheduleCell["shifts"]): string {
  if (shifts.length === 0) return ""
  return `${part(shifts[0].from)}-${part(shifts[shifts.length - 1].to)}`
}

/** The days of one time off for the "On leave 22–24 Nov" badge: one day reads as one date, a range inside a month shares the month, across months shows both. Dates are yyyy-mm-dd. */
export function leaveRangeText(dates: { dayMonth: (d: string) => string }, from: string, to: string): string {
  if (from === to) return dates.dayMonth(from)
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8, 10))}–${dates.dayMonth(to)}` : `${dates.dayMonth(from)}–${dates.dayMonth(to)}`
}
