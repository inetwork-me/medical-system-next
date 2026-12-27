import type { ApiCounterBatch, ApiCounterProduct, ApiSaleLineInput } from "@/lib/api"

/* The lines of a sale on the counter: one line per batch, so a product can be on two lines. */

/** What the counter knows of the products and batches it has seen; a batch that ran out keeps its number and its expiry here. */
export type Known = { products: Record<number, ApiCounterProduct>; batches: Record<number, ApiCounterBatch> }
export const NOTHING_KNOWN: Known = { products: {}, batches: {} }

export function learn(known: Known, products: ApiCounterProduct[]): Known {
  if (!products.length) return known
  return {
    products: { ...known.products, ...Object.fromEntries(products.map((p) => [p.id, p])) },
    batches: { ...known.batches, ...Object.fromEntries(products.flatMap((p) => p.batches.map((b) => [b.id, b]))) },
  }
}

/** Packs of a batch that no other line of the sale takes. */
const room = (b: ApiCounterBatch, lines: ApiSaleLineInput[], except?: number) => b.qty - lines.reduce((n, l) => (l.batch_id === b.id && b.id !== except ? n + l.qty : n), 0)

/** The batches a line can sell from, in selling order; the first one is recommended. */
export const batchesFor = (p: ApiCounterProduct | undefined, lines: ApiSaleLineInput[], line?: ApiSaleLineInput) => (p?.batches ?? []).filter((b) => room(b, lines, line?.batch_id) > 0)

/** One more pack: on the line of the product that has room, else from the next batch on a line of its own. Null when nothing is left. */
export function addPack(lines: ApiSaleLineInput[], p: ApiCounterProduct): { lines: ApiSaleLineInput[]; batch: number } | null {
  const open = lines.findLast((l) => l.product_id === p.id && (p.batches.find((b) => b.id === l.batch_id)?.qty ?? 0) > l.qty)
  if (open) return { lines: setQty(lines, open.batch_id, open.qty + 1), batch: open.batch_id }
  const next = batchesFor(p, lines)[0]
  return next ? { lines: [...lines, { product_id: p.id, batch_id: next.id, qty: 1, skip_reason: null }], batch: next.id } : null
}

export const setQty = (lines: ApiSaleLineInput[], batch: number, qty: number) => (qty < 1 ? lines.filter((l) => l.batch_id !== batch) : lines.map((l) => (l.batch_id === batch ? { ...l, qty } : l)))

/** The line sells from another batch, at most what it holds. A line that is already on that batch takes the packs. */
export function moveLine(lines: ApiSaleLineInput[], from: ApiSaleLineInput, to: ApiCounterBatch, reason: ApiSaleLineInput["skip_reason"]) {
  const other = lines.find((l) => l.batch_id === to.id && l.batch_id !== from.batch_id)
  const line = { product_id: from.product_id, batch_id: to.id, qty: Math.min(to.qty, from.qty + (other?.qty ?? 0)), skip_reason: reason }
  return lines.filter((l) => l !== other).map((l) => (l.batch_id === from.batch_id ? line : l))
}
