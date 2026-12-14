import assert from "node:assert/strict"
import { test } from "node:test"

import type { SaleLine, WriteOff } from "./data"
import {
  batchPnl,
  cartTotals,
  checkBatchPick,
  expiredOnShelf,
  expiryBucket,
  atBranch,
  inWindow,
  isSellable,
  linesFromMoves,
  marginOf,
  offerPrice,
  pnl,
  pnlBy,
  productPnl,
  recommendedBatch,
  sellOrder,
  sellSoon,
  sellsAfter,
  sumPnl,
  supplierPnl,
  weightedCost,
  writeOffDelta,
  type PBatch,
} from "./rules"

const TODAY = "2026-12-08"

function batch(batchNo: string, expiry: string, qty: number, o: Partial<PBatch> = {}): PBatch {
  const productId = o.productId ?? "amlodipine-5"
  return {
    id: `${batchNo}@olaya`,
    key: `${productId}:${batchNo}`,
    productId,
    branch: "olaya",
    batchNo,
    expiry,
    qty,
    unitCost: 10,
    sellPrice: 18.5,
    basePrice: 18.5,
    onOffer: false,
    receivedQty: qty,
    closed: false,
    rows: [{ id: `${batchNo}@olaya`, branch: "olaya", qty, source: "stock" }],
    ...o,
  }
}
const line = (batchNo: string, qty: number, unitPrice: number, unitCost: number, o: Partial<SaleLine> = {}): SaleLine => ({
  saleId: "S-1",
  productId: "amlodipine-5",
  batchNo,
  qty,
  unitPrice,
  unitCost,
  at: "2026-12-01T10:00",
  ...o,
})

/* The Amlodipine 5 mg batches as drawn (brief table). */
const B23655 = batch("B-23655", "2027-02-28", 120, { supplierId: "medico", unitCost: 11.6, receivedQty: 300, receivedAt: "2026-02-14" })
const B24117 = batch("B-24117", "2027-08-31", 136, { supplierId: "gulf", unitCost: 11.2, receivedQty: 240, receivedAt: "2026-08-03" })
const B24390 = batch("B-24390", "2027-11-30", 88, { supplierId: "gulf", unitCost: 10.9, receivedQty: 100, receivedAt: "2026-10-30" })
const B22980 = batch("B-22980", "2026-10-31", 0, { supplierId: "redsea", unitCost: 12, receivedQty: 200, closed: true })
const AMLO = [B24390, B22980, B24117, B23655]
const LINES: SaleLine[] = [
  line("B-23655", 150, 18.5, 11.6),
  line("B-23655", 30, 14.9, 11.6),
  line("B-24117", 96, 18.5, 11.2),
  line("B-24117", 8, 16.55, 11.2),
  line("B-24390", 12, 18.5, 10.9),
  line("B-22980", 100, 17, 12, { at: "2026-08-20T10:00" }),
  line("B-22980", 50, 8.6, 12, { at: "2026-10-12T10:00" }),
]
const WRITE_OFFS: WriteOff[] = [{ productId: "amlodipine-5", batchNo: "B-22980", qty: 50, unitCost: 12, at: "2026-11-02T09:00", kind: "expired" }]
const near = (a: number | undefined, b: number, eps = 0.005) => assert.ok(a !== undefined && Math.abs(a - b) < eps, `expected ${b}, got ${a}`)

test("sell order is FEFO: the soonest expiry sells first", () => {
  assert.deepEqual(
    sellOrder(AMLO, "amlodipine-5", TODAY).map((b) => b.batchNo),
    ["B-23655", "B-24117", "B-24390"]
  )
  assert.equal(recommendedBatch(AMLO, "amlodipine-5", TODAY)?.batchNo, "B-23655")
})

test("same expiry → FIFO: the batch received first sells first, whatever its number", () => {
  const late = batch("B-10000", "2027-05-31", 10, { receivedAt: "2026-11-01" })
  const early = batch("B-99999", "2027-05-31", 10, { receivedAt: "2026-06-01" })
  assert.deepEqual(
    sellOrder([late, early], "amlodipine-5", TODAY).map((b) => b.batchNo),
    ["B-99999", "B-10000"]
  )
  // No received date on either: Stock's FEFO tie-break (batch number) decides.
  const a = batch("B-2", "2027-05-31", 1)
  const b = batch("B-1", "2027-05-31", 1)
  assert.deepEqual(sellOrder([a, b], "amlodipine-5", TODAY).map((x) => x.batchNo), ["B-1", "B-2"])
})

test("expired, closed and empty batches are blocked and never recommended", () => {
  const expired = batch("V-1022", "2026-11-30", 4)
  const empty = batch("B-1", "2027-01-31", 0)
  assert.equal(isSellable(expired, TODAY), false)
  assert.equal(isSellable(B22980, TODAY), false)
  assert.equal(isSellable(empty, TODAY), false)
  assert.equal(expiryBucket(expired, TODAY), "expired")
  assert.equal(recommendedBatch([expired, empty, B24390], "amlodipine-5", TODAY)?.batchNo, "B-24390")
  assert.deepEqual(checkBatchPick(expired, B24390, "the pack in hand", TODAY), { ok: false, error: "blocked" })
})

test("picking another batch needs a reason; the recommended one doesn't", () => {
  assert.deepEqual(checkBatchPick(B23655, B23655, undefined, TODAY), { ok: true })
  assert.deepEqual(checkBatchPick(B24117, B23655, "", TODAY), { ok: false, error: "reasonRequired" })
  assert.deepEqual(checkBatchPick(B24117, B23655, "   ", TODAY), { ok: false, error: "reasonRequired" })
  assert.deepEqual(checkBatchPick(B24117, B23655, "The pack in hand is from B-24117", TODAY), {
    ok: true,
    override: { reason: "The pack in hand is from B-24117", skipped: "B-23655" },
  })
  // The skipped batch stays first in line.
  assert.equal(recommendedBatch(AMLO, "amlodipine-5", TODAY)?.batchNo, "B-23655")
})

test("batch P&L: revenue, own batch cost, avg sold, margin", () => {
  const p = batchPnl("amlodipine-5:B-23655", LINES, WRITE_OFFS)
  assert.equal(p.qty, 180)
  assert.equal(p.revenue, 3222)
  assert.equal(p.cost, 2088)
  assert.equal(p.profit, 1134)
  near(p.avgSold, 17.9)
  near(p.margin * 100, 35.2, 0.05)
  assert.equal(batchPnl("amlodipine-5:B-24117", LINES, WRITE_OFFS).profit, 743.6)
  assert.equal(batchPnl("amlodipine-5:B-24390", LINES, WRITE_OFFS).profit, 91.2)
})

test("write-offs are subtracted at the batch's cost", () => {
  const p = batchPnl("amlodipine-5:B-22980", LINES, WRITE_OFFS)
  assert.equal(p.revenue, 2130)
  assert.equal(p.cost, 1800)
  assert.equal(p.writeOffs, 600)
  assert.equal(p.writeOffQty, 50)
  assert.equal(p.profit, -270)
  near(p.avgSold, 14.2)
  near(p.margin * 100, -12.7, 0.05)
})

test("product P&L is weighted, never an average of averages", () => {
  const p = productPnl("amlodipine-5", LINES, WRITE_OFFS)
  assert.equal(p.qty, 446)
  assert.equal(p.revenue, 7482.4)
  assert.equal(p.cost, 5183.6)
  assert.equal(p.writeOffs, 600)
  assert.equal(p.profit, 1698.8)
  near(p.avgSold, 16.78)
  near(p.margin * 100, 22.7, 0.05)
  // The plain average of the four batch averages would be 17.24 — not what we show.
  const avgOfAvgs = (17.9 + 18.35 + 18.5 + 14.2) / 4
  assert.ok(Math.abs((p.avgSold ?? 0) - avgOfAvgs) > 0.4)
  // Summing the batch P&Ls gives the same weighted totals.
  const keys = ["B-23655", "B-24117", "B-24390", "B-22980"].map((n) => batchPnl(`amlodipine-5:${n}`, LINES, WRITE_OFFS))
  const s = sumPnl(keys)
  assert.equal(s.profit, 1698.8)
  near(s.avgSold, 16.78)
})

test("supplier P&L groups the lines and write-offs of the batches it delivered", () => {
  const supplierOf = (key: string) => AMLO.find((b) => b.key === key)?.supplierId
  assert.equal(supplierPnl("gulf", LINES, WRITE_OFFS, supplierOf).profit, 834.8)
  assert.equal(supplierPnl("medico", LINES, WRITE_OFFS, supplierOf).profit, 1134)
  const red = supplierPnl("redsea", LINES, WRITE_OFFS, supplierOf)
  assert.equal(red.writeOffs, 600)
  assert.equal(red.profit, -270)
  const by = pnlBy(LINES, WRITE_OFFS, (x) => supplierOf(`${x.productId}:${x.batchNo}`))
  assert.equal(by.get("gulf")?.qty, 116)
  near(by.get("gulf")?.avgSold, (1908.4 + 222) / 116)
  assert.equal(sumPnl([...by.values()]).profit, 1698.8)
})

test("average cost is weighted by packs left (head card) or received (All batches row)", () => {
  near(weightedCost([B23655, B24117, B24390], "left"), 11.26)
  near(weightedCost(AMLO, "received"), 11.5)
  assert.equal(weightedCost([], "left"), undefined)
})

test("margin on a price", () => {
  near(marginOf(18.5, 11.4) * 100, 38.4, 0.05)
  near(marginOf(16, 9.8) * 100, 38.75, 0.01)
  assert.equal(marginOf(0, 5), 0)
})

test("Sell soon = sellable batches expiring within 90 days, soonest first", () => {
  const ventolin = batch("V-1187", "2026-12-31", 6, { productId: "ventolin-100" })
  const lantus = batch("L-54870", "2027-03-06", 8, { productId: "lantus-solostar" })
  const day91 = batch("X-91", "2027-03-09", 5, { productId: "x" })
  const expired = batch("G-29110", "2026-11-30", 40, { productId: "glucophage-500" })
  assert.deepEqual(
    sellSoon([lantus, day91, B23655, expired, ventolin, B24117], TODAY).map((b) => b.batchNo),
    ["V-1187", "B-23655", "L-54870"]
  )
  assert.equal(expiryBucket(ventolin, TODAY), "in30")
  assert.equal(expiryBucket(lantus, TODAY), "in90")
  assert.equal(expiryBucket(day91, TODAY), "later")
})

test("a received batch joins the FEFO order", () => {
  const incoming = batch("B-24561", "2027-11-30", 300, { receivedAt: TODAY })
  assert.equal(sellsAfter(incoming, AMLO, TODAY)?.batchNo, "B-24390")
  const sooner = batch("B-24562", "2027-01-31", 50, { receivedAt: TODAY })
  assert.equal(sellsAfter(sooner, AMLO, TODAY), undefined)
})

test("last 30 days window", () => {
  const xs = [{ at: "2026-11-08T09:00" }, { at: "2026-11-07T23:00" }, { at: "2026-12-08T10:00" }]
  assert.equal(inWindow(xs, TODAY, 30).length, 2)
})

test("counter totals: VAT on non-prescription lines, insurer's share of Rx lines", () => {
  const t = cartTotals(
    [
      { qty: 2, unitPrice: 18.5, vatRate: 0, rx: true },
      { qty: 1, unitPrice: 46.75, vatRate: 0, rx: true },
      { qty: 2, unitPrice: 9.5, vatRate: 15, rx: false },
    ],
    0.8
  )
  assert.deepEqual(t, { subtotal: 102.75, vat: 2.85, insurance: 67, pay: 38.6 })
  assert.equal(pnl([]).avgSold, undefined)
})

/* ------------------------------------------------------------------ v16 review fixes */

test("the counter only sees its own branch's packs of a batch", () => {
  const b23655 = batch("B-23655", "2027-02-28", 120, { rows: [{ id: "B-23655@malaz", branch: "malaz", qty: 120, source: "stock" }] })
  const b24117 = batch("B-24117", "2027-08-31", 136, {
    rows: [
      { id: "B-24117@olaya", branch: "olaya", qty: 46, source: "stock" },
      { id: "B-24117@malaz", branch: "malaz", qty: 90, source: "stock" },
    ],
  })
  const olaya = atBranch([b23655, b24117], "olaya")
  assert.deepEqual(
    olaya.map((b) => [b.batchNo, b.qty, b.id]),
    [["B-24117", 46, "B-24117@olaya"]]
  )
  // So Olaya's counter recommends what Olaya holds, even though Malaz's B-23655 expires sooner.
  assert.equal(recommendedBatch(olaya, "amlodipine-5", TODAY)?.batchNo, "B-24117")
  assert.equal(recommendedBatch([b23655, b24117], "amlodipine-5", TODAY)?.batchNo, "B-23655")
})

test("batch P&L includes what Sales sold from the shared batches, once", () => {
  const moves = [
    // Sales › Counter sold 5 packs of B-23655 at 18.50 (receipt R-…): counts.
    { type: "sale" as const, productId: "amlodipine-5", batchId: "B-23655@olaya", qty: -5, at: "2026-12-08T10:00", ref: "R-OLY-1042", unitCost: 11.6, unitPrice: 18.5 },
    // Pharmacy's own sale S-2612-0187 is also a stock move: already in Pharmacy's lines, skipped here.
    { type: "sale" as const, productId: "amlodipine-5", batchId: "B-23655@olaya", qty: -2, at: "2026-12-08T10:05", ref: "S-2612-0187", unitCost: 11.6, unitPrice: 18.5 },
    // A home-visit dose has no price: not a sale.
    { type: "dispense" as const, productId: "vaxigrip-tetra", batchId: "V2611-04@olaya", qty: -1, at: "2026-12-08T11:00", ref: "hv-1" },
    // A dispensed prescription without a batch cost falls back to the product cost.
    { type: "dispense" as const, productId: "amlodipine-5", batchId: "B-24117@olaya", qty: -1, at: "2026-12-08T11:30", ref: "RX-2611-0844", unitPrice: 18.5 },
  ]
  const own = new Set(["S-2612-0187"])
  const lines = linesFromMoves(moves, own, () => 11.2)
  assert.deepEqual(
    lines.map((l) => [l.batchNo, l.qty, l.unitCost, l.unitPrice]),
    [
      ["B-23655", 5, 11.6, 18.5],
      ["B-24117", 1, 11.2, 18.5],
    ]
  )
  const p = batchPnl("amlodipine-5:B-23655", [line("B-23655", 180, 17.9, 11.6), ...lines], [])
  assert.equal(p.qty, 185)
})

test("a discount is worked out once, from the batch's own price, and never below cost", () => {
  assert.equal(offerPrice(28, 14), 22.4)
  // Clicking again still starts from the batch's own price, so it can't compound (22.40 → 17.92 → …).
  assert.equal(offerPrice(28, 14), 22.4)
  assert.equal(offerPrice(18.5, 15.5), null)
})

test("expired packs still on the shelf are a loss at batch cost until written off (P&L › By batch −71.60 / −340.40)", () => {
  const v = batch("V-1022", "2026-11-30", 4, { productId: "ventolin-100", unitCost: 17.9 })
  const g = batch("G-29110", "2026-11-30", 40, { productId: "glucophage-500", unitCost: 8.51 })
  const live = batch("B-23655", "2027-02-28", 120)
  const closed = batch("B-22980", "2026-10-31", 0, { closed: true, unitCost: 12 })
  const pending = expiredOnShelf([v, g, live, closed], TODAY)
  assert.deepEqual(pending.map((w) => w.batchNo), ["V-1022", "G-29110"])
  assert.equal(pending[0].at, "2026-11-30")
  assert.equal(batchPnl("ventolin-100:V-1022", [], pending).profit, -71.6)
  assert.equal(batchPnl("glucophage-500:G-29110", [], pending).profit, -340.4)
  // Written off: the batch closes with nothing left, so only the recorded write-off counts (never twice).
  assert.deepEqual(expiredOnShelf([{ ...v, qty: 0, closed: true }], TODAY), [])
})

test("a write-off total that already counts expired shelf packs: write-off adds nothing, return takes it out", () => {
  const pending: WriteOff[] = [{ productId: "ventolin-100", batchNo: "V-1022", qty: 4, unitCost: 17.9, at: "2026-11-30", kind: "expired" }]
  const writtenOff: WriteOff = { ...pending[0], at: "2026-12-08T10:00" }
  const damaged: WriteOff = { productId: "amlodipine-5", batchNo: "B-24117", qty: 2, unitCost: 11.2, at: "2026-12-08T10:00", kind: "damaged" }
  assert.deepEqual({ ...writeOffDelta([writtenOff], [], pending), list: undefined }, { amount: 0, batches: 0, list: undefined })
  const ret = writeOffDelta([], [pending[0]], pending)
  assert.equal(ret.amount, -71.6)
  assert.equal(ret.batches, -1)
  const other = writeOffDelta([damaged], [], pending)
  assert.equal(other.amount, 22.4)
  assert.equal(other.batches, 1)
})
