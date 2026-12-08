import assert from "node:assert/strict"
import { test } from "node:test"

import { saleLineBatch } from "./rules"

test("a sale line keeps its batch, that batch's cost and the real price", () => {
  assert.deepEqual(saleLineBatch([{ batchId: "B-23655@malaz", qty: 2, unitCost: 11.6 }], 18.5), { batchId: "B-23655@malaz", unitCost: 11.6, unitPrice: 18.5 })
})

test("a line over two batches keeps the first batch and the weighted cost", () => {
  const r = saleLineBatch(
    [
      { batchId: "B-23655@malaz", qty: 1, unitCost: 11.6 },
      { batchId: "B-24117@malaz", qty: 3, unitCost: 11.2 },
    ],
    16.55
  )
  assert.deepEqual(r, { batchId: "B-23655@malaz", unitCost: 11.3, unitPrice: 16.55 })
})

test("nothing changes when the batch has no cost (pre-v16 batches)", () => {
  assert.deepEqual(saleLineBatch([{ batchId: "B-24071@olaya", qty: 1 }], 39), { batchId: "B-24071@olaya", unitPrice: 39 })
  assert.deepEqual(saleLineBatch([{ batchId: "B-1@olaya", qty: 1, unitCost: 5 }, { batchId: "B-2@olaya", qty: 1 }], 9), { batchId: "B-1@olaya", unitPrice: 9 })
  assert.deepEqual(saleLineBatch([], 9), { unitPrice: 9 })
})

test("one verdict on expired: a batch expired on the selling clock can't be sold, even while Stock counts it as in 30 days", async () => {
  const { blockedForSale, expiryState } = await import("./rules")
  const ventolin = { id: "V-1022@olaya", productId: "ventolin-100", branch: "olaya" as const, batchNo: "V-1022", expiry: "2026-11-30", qty: 4 }
  assert.equal(expiryState(ventolin), "in30")
  assert.equal(blockedForSale(ventolin), true)
  assert.equal(blockedForSale({ ...ventolin, expiry: "2027-02-28" }), false)
  assert.equal(blockedForSale({ ...ventolin, expiry: "2027-02-28", closed: true }), true)
})

test("the selling order is FEFO, then the oldest received, then the batch number", async () => {
  const { sellOrderCompare } = await import("./rules")
  const b = (batchNo: string, expiry: string, receivedAt?: string) => ({ id: batchNo, productId: "p", branch: "olaya" as const, batchNo, expiry, qty: 1, receivedAt })
  const list = [b("B-3", "2027-05-31", "2026-10-01"), b("B-1", "2027-05-31", "2026-11-01"), b("B-2", "2027-03-31"), b("B-0", "2027-05-31")]
  assert.deepEqual(
    [...list].sort(sellOrderCompare).map((x) => x.batchNo),
    ["B-2", "B-3", "B-1", "B-0"]
  )
})
