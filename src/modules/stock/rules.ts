import {
  BATCHES,
  BRANCHES,
  CATALOG,
  COUNT_APPROVAL_OVER,
  PO_APPROVAL_OVER,
  PRODUCTS,
  SELL_TODAY,
  STOCK_TODAY,
  type Batch,
  type BranchId,
  type POLine,
  type Product,
  type PurchaseOrder,
  type StockCount,
} from "./data"

/* Stock rules (brief v11.0 · Stock): pure functions over the records; the store keeps changes, these decide what they mean. */

const DAY = 86_400_000
const day = (iso: string) => Date.parse(iso.slice(0, 10) + "T00:00:00Z")
/** Whole days from the demo clock to a date (negative = past). */
export const daysUntil = (iso: string) => Math.round((day(iso) - day(STOCK_TODAY)) / DAY)
export const addDays = (iso: string, n: number) => new Date(day(iso) + n * DAY).toISOString().slice(0, 10)

/* ------------------------------------------------------------------ batches */

export type ExpiryState = "expired" | "in30" | "in90" | "ok"
export function expiryState(b: Pick<Batch, "expiry">): ExpiryState {
  const d = daysUntil(b.expiry)
  if (d < 0) return "expired"
  if (d <= 30) return "in30"
  if (d <= 90) return "in90"
  return "ok"
}
/** Expired batches are blocked: they can't be sold, dispensed, transferred or ordered online. */
export const isBlocked = (b: Pick<Batch, "expiry">) => expiryState(b) === "expired"
/** "Sell first · 3 months": months left, rounded (product page). */
export const monthsLeft = (b: Pick<Batch, "expiry">) => Math.max(1, Math.round(daysUntil(b.expiry) / 30))

/** FEFO: first expiry, first out. Ties keep the batch number order. */
export const fefo = (a: Batch, b: Batch) => a.expiry.localeCompare(b.expiry) || a.batchNo.localeCompare(b.batchNo)
/**
 * Selling order (v16.0, one rule for Stock, Sales and Pharmacy): FEFO first (soonest expiry), ties FIFO by when the batch was
 * received, then the batch number. A batch without a received date goes after the dated ones of the same expiry.
 */
export const sellOrderCompare = (a: Batch, b: Batch) => a.expiry.localeCompare(b.expiry) || (a.receivedAt ?? "9999").localeCompare(b.receivedAt ?? "9999") || fefo(a, b)
/** Can't leave the shelf: expired on Stock's clock or on the selling clock (`SELL_TODAY`), or closed. */
export const blockedForSale = (b: Pick<Batch, "expiry" | "closed">) => isBlocked(b) || b.expiry.slice(0, 10) < SELL_TODAY || !!b.closed

/** Units that can leave a branch (sale, dispense, transfer): live batches only. */
export const branchStock = (batches: Batch[], productId: string, branch: BranchId) =>
  batches.filter((b) => b.productId === productId && b.branch === branch && !isBlocked(b)).reduce((n, b) => n + b.qty, 0)
export const totalStock = (batches: Batch[], productId: string) => BRANCHES.reduce((n, br) => n + branchStock(batches, productId, br), 0)

/* ------------------------------------------------------------------ product status */

export type ProductStatus = { kind: "out" | "low" | "ok"; branch?: BranchId }
/** Out at a branch beats low; the first branch in O · M · J order is named. */
export function productStatus(p: Product, batches: Batch[]): ProductStatus {
  const out = BRANCHES.find((br) => branchStock(batches, p.id, br) === 0)
  if (out) return { kind: "out", branch: out }
  const low = BRANCHES.find((br) => branchStock(batches, p.id, br) < p.reorder[br].point)
  if (low) return { kind: "low", branch: low }
  return { kind: "ok" }
}
/** Below reorder point anywhere (out counts too). */
export const belowReorder = (p: Product, batches: Batch[], branch?: BranchId) =>
  (branch ? [branch] : BRANCHES).some((br) => branchStock(batches, p.id, br) < p.reorder[br].point)

/** Margin on the counter price, whole percent. */
export const margin = (p: Product) => Math.round(((p.prices.counter - p.prices.cost) / p.prices.counter) * 100)
/** Units sold per day (30-day average) and how many days the stock lasts at that rate. */
export const perDay = (p: Product) => Math.round(p.sold30 / 30)
export const lastsDays = (p: Product, batches: Batch[]) => {
  const d = perDay(p)
  return d ? Math.floor(totalStock(batches, p.id) / d) : undefined
}

/* ------------------------------------------------------------------ catalogue figures (design constants + the session's change) */

/**
 * The design's catalogue-wide numbers cover 2,418 products; the app holds the sample. A figure moves by exactly what the
 * session changed in the sample: base + (now − at start).
 */
export const withDelta = (base: number, now: number, start: number) => Math.max(0, base + now - start)

const costOf = (products: Product[], id: string) => products.find((p) => p.id === id)?.prices.cost ?? 0
const valueAt = (products: Product[], batches: Batch[], branch: BranchId) =>
  batches.filter((b) => b.branch === branch && !isBlocked(b)).reduce((n, b) => n + b.qty * costOf(products, b.productId), 0)

export type StockFigures = {
  products: number
  low: number
  out: number
  batches: number
  expired: number
  in30: number
  in90: number
  in90Value: number
  value: Record<BranchId, number>
  totalValue: number
}

function sampleFigures(products: Product[], batches: Batch[]) {
  const live = batches.filter((b) => b.qty > 0)
  const st = products.map((p) => productStatus(p, batches))
  const in90 = live.filter((b) => ["in30", "in90"].includes(expiryState(b)))
  return {
    products: products.length,
    low: st.filter((s) => s.kind === "low").length,
    out: st.filter((s) => s.kind === "out").length,
    batches: live.length,
    expired: live.filter((b) => expiryState(b) === "expired").length,
    in30: live.filter((b) => expiryState(b) === "in30").length,
    in90: in90.length,
    in90Value: in90.reduce((n, b) => n + b.qty * costOf(products, b.productId), 0),
    value: Object.fromEntries(BRANCHES.map((br) => [br, valueAt(products, batches, br)])) as Record<BranchId, number>,
  }
}
const START = sampleFigures(PRODUCTS, BATCHES)

export function stockFigures(products: Product[], batches: Batch[]): StockFigures {
  const now = sampleFigures(products, batches)
  const value = Object.fromEntries(BRANCHES.map((br) => [br, Math.round(withDelta(CATALOG.value[br], now.value[br], START.value[br]))])) as Record<BranchId, number>
  return {
    products: withDelta(CATALOG.products, now.products, START.products),
    low: withDelta(CATALOG.low, now.low, START.low),
    out: withDelta(CATALOG.out, now.out, START.out),
    batches: withDelta(CATALOG.batches, now.batches, START.batches),
    expired: withDelta(CATALOG.expired, now.expired, START.expired),
    in30: withDelta(CATALOG.in30, now.in30, START.in30),
    in90: withDelta(CATALOG.in90, now.in90, START.in90),
    in90Value: Math.round(withDelta(CATALOG.in90Value, now.in90Value, START.in90Value)),
    value,
    totalValue: BRANCHES.reduce((n, br) => n + value[br], 0),
  }
}

/* ------------------------------------------------------------------ counts */

export const lineDiff = (l: { system: number; counted?: number }) => (l.counted === undefined ? 0 : l.counted - l.system)
/** Differences so far: items with a difference and their net value at cost (positive = short). */
export function countDiffs(c: StockCount, products: Product[]) {
  const listed = c.lines.filter((l) => lineDiff(l) !== 0)
  const value = listed.reduce((n, l) => n - lineDiff(l) * costOf(products, l.productId), 0)
  return { items: listed.length + c.hidden.items, value: Math.round(value + c.hidden.value) }
}
export const countNeedsApproval = (c: StockCount, products: Product[]) => Math.abs(countDiffs(c, products).value) > COUNT_APPROVAL_OVER
export const isCountOpen = (c: StockCount) => c.status === "running" || c.status === "paused"

/* ------------------------------------------------------------------ purchase orders */

export const lineTotal = (l: POLine) => l.ordered * l.cost
export const poTotal = (po: Pick<PurchaseOrder, "lines">) => Math.round(po.lines.reduce((n, l) => n + lineTotal(l), 0) * 100) / 100
export const poReceivedValue = (po: Pick<PurchaseOrder, "lines">) => Math.round(po.lines.reduce((n, l) => n + (l.received ?? 0) * l.cost, 0) * 100) / 100
export const poUnits = (po: Pick<PurchaseOrder, "lines">) => po.lines.reduce((n, l) => n + l.ordered, 0)
export const poReceivedUnits = (po: Pick<PurchaseOrder, "lines">) => po.lines.reduce((n, l) => n + (l.received ?? 0), 0)
export const backOrder = (l: POLine) => (l.received === undefined ? 0 : Math.max(0, l.ordered - l.received))
export const needsPoApproval = (total: number) => total > PO_APPROVAL_OVER
/** Open = not closed. An order closes once it's received in full and its supplier bill is paid in Billing. */
export const isPoOpen = (po: PurchaseOrder) => !(po.status === "received" && po.billPaid)

/* ------------------------------------------------------------------ v16.0: batch cost and price on sale lines */

/** A batch a sale or dispense line came from, and that batch's cost per pack when it has one. */
export type TakenBatch = { batchId: string; qty: number; unitCost?: number }
/** What a sale line keeps about where it came from: the batch (the first, when it spans several), its cost and the real price. */
export type SaleLineBatch = { batchId?: string; unitCost?: number; unitPrice: number }

/**
 * The batch facts a sale line keeps (v16.0). `batchId` is the batch it came from (the first one when it spans several);
 * `unitCost` is the weighted cost per pack, only when every batch it came from has a cost (else it's left out, as before
 * v16); `unitPrice` is the price the line really sold at.
 */
export function saleLineBatch(taken: TakenBatch[], unitPrice: number): SaleLineBatch {
  const qty = taken.reduce((n, b) => n + b.qty, 0)
  const costed = taken.length > 0 && taken.every((b) => b.unitCost !== undefined)
  const unitCost = costed && qty > 0 ? Math.round((taken.reduce((n, b) => n + b.qty * b.unitCost!, 0) / qty) * 100) / 100 : undefined
  return { ...(taken[0] && { batchId: taken[0].batchId }), ...(unitCost !== undefined && { unitCost }), unitPrice }
}
