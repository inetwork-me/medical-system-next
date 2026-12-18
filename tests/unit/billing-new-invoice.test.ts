import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiNiInsurer, ApiNiService } from "../../src/lib/api/billing-new-invoice.ts"
import { addLine, clampQty, copayOf, previewOf, priceKeyOf } from "../../src/modules/billing/new-invoice-calc.ts"

const svc = (code: string, cash: number, bupa = cash): ApiNiService => ({ code, name_en: code, name_ar: code, prices: { cash, bupa } })
const bupa: ApiNiInsurer = { key: "bupa", name_en: "Bupa", name_ar: "بوبا", short_en: "Bupa", short_ar: "بوبا", classes: ["A", "B"], copay: { pct: 20, cap: 75, cap_classes: ["B"] } }

describe("New invoice preview", () => {
  it("prices a cash invoice with 15% VAT rounded per line and the patient pays it all", () => {
    const p = previewOf({ lines: [{ service: svc("A", 10), qty: 3 }, { service: svc("B", 3), qty: 1 }], payer: "cash", insurer: undefined, cls: null, vatRule: "standard" })
    assert.equal(p.subtotal, 33)
    assert.equal(p.vat, 4.95)
    assert.equal(p.total, 37.95)
    assert.equal(p.patientShare, 37.95)
    assert.equal(p.insurerShare, 0)
  })

  it("has no VAT for a citizen or a zero-rated patient", () => {
    const p = previewOf({ lines: [{ service: svc("A", 200), qty: 1 }], payer: "cash", insurer: undefined, cls: null, vatRule: "citizen" })
    assert.equal(p.vat, 0)
    assert.equal(p.total, 200)
    assert.equal(previewOf({ lines: [{ service: svc("A", 200), qty: 1 }], payer: "cash", insurer: undefined, cls: null, vatRule: "zero" }).rate, 0)
  })

  it("splits an insured invoice by the co-pay, with the cap only for the classes that have one", () => {
    const lines = [{ service: svc("BX", 500, 450), qty: 1 }]
    const b = previewOf({ lines, payer: "insurance", insurer: bupa, cls: "B", vatRule: "standard" })
    assert.equal(b.total, 517.5)
    assert.equal(b.patientShare, 75)
    assert.equal(b.insurerShare, 442.5)
    assert.equal(b.capped, true)
    const a = previewOf({ lines, payer: "insurance", insurer: bupa, cls: "A", vatRule: "standard" })
    assert.equal(a.patientShare, 103.5)
    assert.equal(a.capped, false)
  })

  it("uses the insurer's own price for Insurance and cash for Cash and Company", () => {
    assert.equal(priceKeyOf("insurance", "bupa"), "bupa")
    assert.equal(priceKeyOf("cash", "bupa"), "cash")
    assert.equal(priceKeyOf("company", null), "cash")
  })

  it("makes the company pay everything and the patient nothing", () => {
    const p = previewOf({ lines: [{ service: svc("A", 100), qty: 2 }], payer: "company", insurer: undefined, cls: null, vatRule: "standard" })
    assert.equal(p.total, 230)
    assert.equal(p.patientShare, 0)
    assert.equal(p.insurerShare, 230)
  })

  it("leaves a line with no price for the payer out of the sums", () => {
    const p = previewOf({ lines: [{ service: svc("A", 100, 0), qty: 1 }], payer: "insurance", insurer: bupa, cls: "A", vatRule: "standard" })
    assert.equal(p.lines[0].price, null)
    assert.equal(p.total, 0)
  })

  it("reads the co-pay of an insurer for a class", () => {
    assert.deepEqual(copayOf(bupa, "B"), { pct: 20, cap: 75 })
    assert.deepEqual(copayOf(bupa, "A"), { pct: 20, cap: null })
    assert.equal(copayOf(undefined, "A"), null)
  })

  it("keeps the qty from 1 to 99 and raises it when the same code is added again", () => {
    assert.equal(clampQty("0"), 1)
    assert.equal(clampQty("250"), 99)
    assert.equal(clampQty("abc"), 1)
    assert.equal(clampQty("12"), 12)
    const once = addLine([], svc("A", 10))
    const twice = addLine(once, svc("A", 10))
    assert.equal(twice.length, 1)
    assert.equal(twice[0].qty, 2)
    assert.equal(addLine([{ service: svc("A", 10), qty: 99 }], svc("A", 10))[0].qty, 99)
  })
})
