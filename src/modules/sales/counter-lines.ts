import type { ApiSalesInput, ApiSalesItem, ApiSalesLineInput, ApiSalesQuote } from "@/lib/api"

/** A line of the sale on the counter. An item is on one line only. */
export type CounterLine = { kind: ApiSalesItem["kind"]; id: number; qty: number }

export const keyOf = (x: { kind: ApiSalesItem["kind"]; id: number }) => `${x.kind}:${x.id}`

/** The items this counter has seen, with the price and the packs the server sent last. */
export type KnownItems = Record<string, ApiSalesItem>
export const learnItems = (known: KnownItems, items: ApiSalesItem[]): KnownItems => (items.length ? { ...known, ...Object.fromEntries(items.map((x) => [keyOf(x), x])) } : known)

export const toLineInput = (l: CounterLine): ApiSalesLineInput => (l.kind === "service" ? { service_id: l.id, qty: l.qty } : { product_id: l.id, qty: l.qty })
export const toInput = (sale: { held: { id: number } | null; customer: { id: number } | null; coupon: string; lines: CounterLine[] }): ApiSalesInput => ({
  sale_id: sale.held?.id ?? null,
  patient_id: sale.customer?.id ?? null,
  coupon: sale.coupon || null,
  lines: sale.lines.map(toLineInput),
})

/** The lines of a held sale from the amounts the server sent with it. */
export const linesOf = (q: ApiSalesQuote): CounterLine[] =>
  q.lines.flatMap((l): CounterLine[] => (l.service_id !== null ? [{ kind: "service", id: l.service_id, qty: l.qty }] : l.product_id !== null ? [{ kind: "product", id: l.product_id, qty: l.qty }] : []))

/** One more, one less or a new line; a line at 0 goes away. */
export const setLine = (lines: CounterLine[], x: { kind: ApiSalesItem["kind"]; id: number }, qty: number): CounterLine[] => {
  if (qty <= 0) return lines.filter((l) => keyOf(l) !== keyOf(x))
  return lines.some((l) => keyOf(l) === keyOf(x)) ? lines.map((l) => (keyOf(l) === keyOf(x) ? { ...l, qty } : l)) : [...lines, { kind: x.kind, id: x.id, qty }]
}
