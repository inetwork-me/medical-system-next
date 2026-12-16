import type { TubeKey } from "./data"

/** The order summary of the New lab order form, added up from the tests the API returned (pure, no React). */

/** Insurer share when the patient has a payer (the same fixed share as the design; the real charge comes with Billing). */
export const PAYER_SHARE = 0.8

/** The order the tubes are drawn in (matches the server). */
const ORDER_OF_DRAW: readonly string[] = ["blue", "red", "gold", "green", "lav", "grey", "urine", "bottle"]

type SumTest = { tube: string; volume_ml: number; price_sar: number }

/** One tube per colour, the largest volume among its tests, in the order of draw. */
export function tubesOf(tests: readonly SumTest[]): { no: number; type: TubeKey; volumeMl?: number }[] {
  const by = new Map<string, number>()
  for (const x of tests) by.set(x.tube, Math.max(by.get(x.tube) ?? 0, x.volume_ml))
  const rank = (k: string) => (ORDER_OF_DRAW.indexOf(k) === -1 ? ORDER_OF_DRAW.length : ORDER_OF_DRAW.indexOf(k))
  return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([type, ml], i) => ({ no: i + 1, type: type as TubeKey, volumeMl: ml > 0 ? ml : undefined }))
}

/** Total, what the insurer covers (whole riyals) and what the patient pays. */
export function totalsOf(tests: readonly SumTest[], hasPayer: boolean) {
  const total = tests.reduce((s, x) => s + x.price_sar, 0)
  const covers = hasPayer ? Math.round(total * PAYER_SHARE) : 0
  return { total, covers, pays: total - covers }
}
