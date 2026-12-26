/** Plain helpers of the appointment reports on the API: text and axes made from the server's figures. No React, so they are unit tested. */

/** A signed whole or one-decimal number: "+3", "−1.1", "0". Undefined when one side is unknown. */
export function signedDiff(now: number | null, before: number | null): string | undefined {
  if (now === null || before === null) return undefined
  const v = Math.round((now - before) * 10) / 10
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}`
}

/** The change in percent against the days before; undefined when there was nothing before. */
export function percentChange(now: number, before: number): string | undefined {
  if (before <= 0) return undefined
  const v = Math.round(((now - before) / before) * 100)
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}%`
}

export const percent = (v: number | null): string => (v === null ? "—" : `${v}%`)

/** Good, bad or level, for a figure that should go up (or down). */
export function trend(now: number | null, before: number | null, better: "up" | "down"): "success" | "warning" | "neutral" {
  if (now === null || before === null || now === before) return "neutral"
  return now > before === (better === "up") ? "success" : "warning"
}

/** Minutes as hours with one decimal at most. */
export const hoursOf = (minutes: number): number => Math.round(minutes / 6) / 10

/** An axis of four even steps that holds every value and is at least `floor` high. */
export function axisOf(values: number[], floor: number): { vmax: number; ticks: number[] } {
  const raw = Math.max(floor, ...values) / 4
  const unit = raw > 100 ? 50 : raw > 10 ? 5 : 1
  const step = Math.max(1, Math.ceil(raw / unit) * unit)
  return { vmax: step * 4, ticks: [4, 3, 2, 1, 0].map((i) => i * step) }
}

/** The place of the highest value, or undefined when every value is nothing. */
export function peak(values: (number | null)[]): number | undefined {
  const max = Math.max(0, ...values.map((v) => v ?? 0))
  return max > 0 ? values.indexOf(max) : undefined
}

/** The one or two highest weekdays (0 is Sunday), highest first; empty when nobody missed a visit. */
export function topWeekdays(values: (number | null)[]): number[] {
  return values
    .map((v, i) => ({ v: v ?? 0, i }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .slice(0, 2)
    .map((x) => x.i)
}

/** The clock time in Riyadh of an ISO time, or a dash. */
export const riyadhTime = (iso: string | null): string => (iso ? new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(11, 16) : "—")

/** The rows of a CSV text under its header. A line break inside a quoted cell does not start a new row. */
export function csvRows(text: string): number {
  const lines = text.replace(/"[^"]*"/g, "").split(/\r?\n/).filter((l) => l !== "")
  return Math.max(0, lines.length - 1)
}
