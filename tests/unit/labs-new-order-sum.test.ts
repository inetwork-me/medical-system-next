import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { totalsOf, tubesOf } from "../../src/modules/labs/new-order-sum.ts"

const t = (tube: string, volume_ml: number, price_sar = 0) => ({ tube, volume_ml, price_sar })

describe("New lab order summary", () => {
  it("draws one tube per colour, in the order of draw, with the largest volume", () => {
    const tubes = tubesOf([t("gold", 3), t("lav", 2), t("gold", 5), t("blue", 2.7)])
    assert.deepEqual(
      tubes.map((x) => [x.no, x.type, x.volumeMl]),
      [
        [1, "blue", 2.7],
        [2, "gold", 5],
        [3, "lav", 2],
      ]
    )
  })

  it("leaves the volume out when no test names one", () => {
    assert.equal(tubesOf([t("urine", 0)])[0].volumeMl, undefined)
  })

  it("has no tubes for no tests", () => {
    assert.deepEqual(tubesOf([]), [])
  })

  it("adds the price and splits it with the payer", () => {
    assert.deepEqual(totalsOf([t("gold", 1, 100), t("lav", 1, 325)], true), { total: 425, covers: 340, pays: 85 })
    assert.deepEqual(totalsOf([t("gold", 1, 100)], false), { total: 100, covers: 0, pays: 100 })
  })
})
