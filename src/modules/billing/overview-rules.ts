import type { ApiOverviewMoney } from "../../lib/api/billing-overview.ts"

/** A round step for about five parts of `top`: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(top: number): number {
  const raw = top / 5
  const ten = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 2.5, 5].find((m) => m * ten >= raw) ?? 10) * ten
}

/** The ticks of the Money in chart, in SAR thousands: they follow the real bars (a day of refunds can go below zero). */
export function moneyTicks(days: ApiOverviewMoney["days"]): number[] {
  const high = Math.max(0, ...days.map((d) => Math.max(d.patients, 0) + Math.max(d.insurers, 0))) / 1000
  const low = Math.min(0, ...days.map((d) => Math.min(d.patients, 0) + Math.min(d.insurers, 0))) / 1000
  if (high === 0 && low === 0) return [0, 10, 20, 30, 40, 50]
  const step = niceStep(Math.max(high, -low))
  const from = Math.floor(low / step)
  const to = Math.ceil(high / step)
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(6)))
}

/** Each payer's share of the month's money in; a payer below zero (more refunds than payments) has no slice. */
export function payerShares(month: ApiOverviewMoney["month"]) {
  const base = month.payers.reduce((s, p) => s + Math.max(p.amount, 0), 0)
  return month.payers.map((p) => ({ ...p, slice: Math.max(p.amount, 0), pct: base > 0 ? Math.round((Math.max(p.amount, 0) / base) * 100) : 0 }))
}
