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
