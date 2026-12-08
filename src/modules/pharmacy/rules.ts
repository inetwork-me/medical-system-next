import type { Batch, BranchId } from "@/modules/stock/data"
import { fefo } from "@/modules/stock/rules"
import { SELL_SOON_DAYS, type SaleLine, type WriteOff } from "./data"

/*
 * Pharmacy rules (brief v16.0 · Part A): pure functions, unit-tested in rules.test.ts. The store keeps what happened; these
 * decide the selling order, what an override needs, and what each batch, product and supplier earned.
 */

/* ------------------------------------------------------------------ batch model */

/** One batch as Pharmacy sees it: a batch number of a product, its branch rows added up, with its money facts filled in. */
export type PBatch = Batch & {
  /** product:batchNo — batch numbers repeat across products (B-23980 is strips and aspirin). */
  key: string
  unitCost: number
  sellPrice: number
  receivedQty: number
  closed: boolean
  invoice?: string
  action?: "return" | "discount" | "transfer"
  /** The branch rows behind it (Stock keeps a batch per branch); `source` = whose store holds the row. */
  rows: { id: string; branch: BranchId; qty: number; source: "stock" | "pharmacy" }[]
}

const DAY = 86_400_000
const dayOf = (iso: string) => Date.parse(iso.slice(0, 10) + "T00:00:00Z")
/** Whole days from `today` to the date (negative = past). */
export const daysUntil = (iso: string, today: string) => Math.round((dayOf(iso) - dayOf(today)) / DAY)

export type ExpiryBucket = "expired" | "in30" | "in90" | "later"
export function expiryBucket(b: Pick<Batch, "expiry">, today: string): ExpiryBucket {
  const d = daysUntil(b.expiry, today)
  if (d < 0) return "expired"
  if (d <= 30) return "in30"
  if (d <= SELL_SOON_DAYS) return "in90"
  return "later"
}
/** Expired batches are blocked: never sold, picked or offered. */
export const isExpired = (b: Pick<Batch, "expiry">, today: string) => daysUntil(b.expiry, today) < 0
/** Can this batch leave the shelf today? Open, not expired, something left. */
export const isSellable = (b: Pick<PBatch, "expiry" | "qty" | "closed">, today: string) => !b.closed && b.qty > 0 && !isExpired(b, today)

/**
 * Selling order: FEFO first (soonest expiry), ties FIFO by when the batch was received, then Stock's own tie-break
 * (batch number). A batch without a received date goes after the dated ones of the same expiry.
 */
export function sellOrderCompare(a: Batch, b: Batch) {
  return a.expiry.localeCompare(b.expiry) || (a.receivedAt ?? "9999").localeCompare(b.receivedAt ?? "9999") || fefo(a, b)
}
/** The sellable batches of a product in the order the counter takes them. */
export function sellOrder<T extends PBatch>(batches: T[], productId: string, today: string): T[] {
  return batches.filter((b) => b.productId === productId && isSellable(b, today)).sort(sellOrderCompare)
}
/** The batch the counter pre-picks ("Sell first"). */
export const recommendedBatch = <T extends PBatch>(batches: T[], productId: string, today: string): T | undefined => sellOrder(batches, productId, today)[0]

/** "Sell soon" list: sellable batches that expire within 90 days, soonest first. */
export function sellSoon<T extends PBatch>(batches: T[], today: string, days = SELL_SOON_DAYS): T[] {
  return batches.filter((b) => isSellable(b, today) && daysUntil(b.expiry, today) <= days).sort(sellOrderCompare)
}

/** Where a newly received batch lands in the selling order: the batch it sells after (undefined = it sells first). */
export function sellsAfter<T extends PBatch>(incoming: T, batches: T[], today: string): T | undefined {
  const order = sellOrder([...batches.filter((b) => b.key !== incoming.key), incoming], incoming.productId, today)
  const i = order.findIndex((b) => b.key === incoming.key)
  return i > 0 ? order[i - 1] : undefined
}

/* ------------------------------------------------------------------ override */

export type OverrideCheck = { ok: true; override?: { reason: string; skipped: string } } | { ok: false; error: "blocked" | "reasonRequired" }
/**
 * Picking a batch at the counter. The recommended one needs nothing. Any other open batch needs a reason, which goes in the
 * sale log; the skipped batch stays first in line (nothing about it changes). Expired batches can't be picked at all.
 */
export function checkBatchPick(picked: PBatch, recommended: PBatch | undefined, reason: string | undefined, today: string): OverrideCheck {
  if (!isSellable(picked, today)) return { ok: false, error: "blocked" }
  if (!recommended || picked.key === recommended.key) return { ok: true }
  const r = reason?.trim()
  if (!r) return { ok: false, error: "reasonRequired" }
  return { ok: true, override: { reason: r, skipped: recommended.batchNo } }
}

/* ------------------------------------------------------------------ money */

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
/** Margin on a price, as a fraction (0.384 = 38.4%); 0 when there's no price. */
export const marginOf = (price: number, cost: number) => (price > 0 ? (price - cost) / price : 0)

export type Pnl = {
  /** Packs sold. */
  qty: number
  revenue: number
  cost: number
  /** Written-off packs × their batch cost. */
  writeOffs: number
  writeOffQty: number
  profit: number
  /** profit ÷ revenue (fraction); 0 without revenue. */
  margin: number
  /** revenue ÷ packs sold; undefined when nothing sold. */
  avgSold?: number
}

/**
 * P&L of a set of sale lines and write-offs: revenue = Σ qty × unitPrice, cost = Σ qty × unitCost (each line's own batch
 * cost), write-offs = Σ qty × unitCost, profit = revenue − cost − write-offs. Totals are always summed from the lines, so a
 * product or "All batches" total is weighted, never an average of averages.
 */
export function pnl(lines: Pick<SaleLine, "qty" | "unitPrice" | "unitCost">[], writeOffs: Pick<WriteOff, "qty" | "unitCost">[] = []): Pnl {
  let qty = 0
  let revenue = 0
  let cost = 0
  for (const l of lines) {
    qty += l.qty
    revenue += l.qty * l.unitPrice
    cost += l.qty * l.unitCost
  }
  let wo = 0
  let woQty = 0
  for (const w of writeOffs) {
    wo += w.qty * w.unitCost
    woQty += w.qty
  }
  revenue = round2(revenue)
  cost = round2(cost)
  wo = round2(wo)
  const profit = round2(revenue - cost - wo)
  return { qty, revenue, cost, writeOffs: wo, writeOffQty: woQty, profit, margin: revenue ? profit / revenue : 0, avgSold: qty ? revenue / qty : undefined }
}

/** Adds P&Ls up (from their sums, so the result is weighted). */
export function sumPnl(list: Pnl[]): Pnl {
  const qty = list.reduce((n, p) => n + p.qty, 0)
  const revenue = round2(list.reduce((n, p) => n + p.revenue, 0))
  const cost = round2(list.reduce((n, p) => n + p.cost, 0))
  const writeOffs = round2(list.reduce((n, p) => n + p.writeOffs, 0))
  const writeOffQty = list.reduce((n, p) => n + p.writeOffQty, 0)
  const profit = round2(revenue - cost - writeOffs)
  return { qty, revenue, cost, writeOffs, writeOffQty, profit, margin: revenue ? profit / revenue : 0, avgSold: qty ? revenue / qty : undefined }
}

type Keyed = { productId: string; batchNo: string }
const keyOf = (x: Keyed) => `${x.productId}:${x.batchNo}`

/** P&L of one batch. */
export const batchPnl = (key: string, lines: SaleLine[], writeOffs: WriteOff[]) =>
  pnl(
    lines.filter((l) => keyOf(l) === key),
    writeOffs.filter((w) => keyOf(w) === key)
  )
/** P&L of a product (all its batches, weighted). */
export const productPnl = (productId: string, lines: SaleLine[], writeOffs: WriteOff[]) =>
  pnl(
    lines.filter((l) => l.productId === productId),
    writeOffs.filter((w) => w.productId === productId)
  )
/** P&L of a supplier: every line and write-off of the batches it delivered (write-offs count against it). */
export function supplierPnl(supplierId: string, lines: SaleLine[], writeOffs: WriteOff[], supplierOf: (batchKey: string) => string | undefined) {
  const mine = (x: Keyed) => supplierOf(keyOf(x)) === supplierId
  return pnl(lines.filter(mine), writeOffs.filter(mine))
}
/** P&L grouped by any key (batch, product, supplier); weighted within each group. */
export function pnlBy(lines: SaleLine[], writeOffs: WriteOff[], key: (x: Keyed) => string | undefined): Map<string, Pnl> {
  const groups = new Map<string, { l: SaleLine[]; w: WriteOff[] }>()
  const at = (k: string) => groups.get(k) ?? groups.set(k, { l: [], w: [] }).get(k)!
  for (const l of lines) {
    const k = key(l)
    if (k) at(k).l.push(l)
  }
  for (const w of writeOffs) {
    const k = key(w)
    if (k) at(k).w.push(w)
  }
  return new Map([...groups].map(([k, g]) => [k, pnl(g.l, g.w)]))
}

/** Lines (or write-offs) on or after `days` before today. */
export const inWindow = <T extends { at: string }>(xs: T[], today: string, days: number) => xs.filter((x) => daysUntil(x.at, today) >= -days && daysUntil(x.at, today) <= 0)

/**
 * Average cost of packs, weighted by how many each batch has: `left` = what is still on the shelf (product head card),
 * `received` = everything that came in (the "All batches" row). Undefined when there are no packs.
 */
export function weightedCost(batches: Pick<PBatch, "qty" | "receivedQty" | "unitCost">[], by: "left" | "received"): number | undefined {
  let n = 0
  let v = 0
  for (const b of batches) {
    const q = by === "left" ? b.qty : b.receivedQty
    n += q
    v += q * b.unitCost
  }
  return n ? v / n : undefined
}

/* ------------------------------------------------------------------ counter */

export type PricedLine = { qty: number; unitPrice: number; vatRate: number; rx: boolean }
/**
 * Counter totals: subtotal = Σ qty × price; VAT on the lines that carry it (non-prescription items); the insurer pays its
 * share of prescription lines when the patient is insured; the patient pays the rest. Rounded to halalas per figure.
 */
export function cartTotals(lines: PricedLine[], cover: number) {
  const subtotal = round2(lines.reduce((n, l) => n + l.qty * l.unitPrice, 0))
  const vat = round2(lines.reduce((n, l) => n + (l.qty * l.unitPrice * l.vatRate) / 100, 0))
  const rx = lines.filter((l) => l.rx).reduce((n, l) => n + l.qty * l.unitPrice, 0)
  const insurance = round2(rx * cover)
  return { subtotal, vat, insurance, pay: round2(subtotal + vat - insurance) }
}

/** Design constants moved by what the session changed: base + (now − at start), never below 0. */
export const withDelta = (base: number, now: number, start: number) => Math.max(0, base + now - start)
