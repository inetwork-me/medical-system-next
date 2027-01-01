/*
 * The pure parts of the Finance dashboard on the real session (REP-03): the month chart's axis and the "who paid" bars.
 * No React and no imports, so the unit tests run them as they are.
 */

const STEPS = [1, 2.5, 5, 10, 25, 50, 100, 250]

export type RevenueUnit = "millions" | "thousands" | "sar"
export const UNIT_SIZE: Record<RevenueUnit, number> = { millions: 1_000_000, thousands: 1000, sar: 1 }

/** The unit of the month chart, from its highest month. No revenue at all keeps SAR millions, as drawn. */
export function revenueUnit(values: number[]): RevenueUnit {
  const top = Math.max(0, ...values)
  return top === 0 || top >= UNIT_SIZE.millions ? "millions" : top >= UNIT_SIZE.thousands ? "thousands" : "sar"
}

/** The month chart's top value and ticks in its unit: 0 to 4 as drawn, taller only when a month would not fit. */
export function revenueScale(inUnit: number[]): { max: number; ticks: number[] } {
  const top = Math.max(0, ...inUnit)
  if (top <= 4) return { max: 4, ticks: [0, 1, 2, 3, 4] }
  const step = STEPS.find((x) => x * 4 >= top) ?? Math.ceil(top / 4)
  return { max: step * 4, ticks: [0, step, step * 2, step * 3, step * 4] }
}

/** The bar of each payer, against the largest share (so the first bar fills the track), never below zero. */
export function shareRatios(shares: number[]): number[] {
  const top = Math.max(0, ...shares)
  return shares.map((s) => (top > 0 ? Math.max(0, s) / top : 0))
}

/** "2026-12" → the month's middle day, for a month name in any language. */
export const monthDay = (ym: string) => new Date(`${ym}-15T12:00:00Z`)
