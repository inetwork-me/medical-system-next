import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiNiService } from "../../src/lib/api/billing-new-invoice.ts"
import { addLine, clampQty, previewOf } from "../../src/modules/billing/new-invoice-calc.ts"

const svc = (code: string, cash: number, bupa = cash): ApiNiService => ({ code, name_en: code, name_ar: code, prices: { cash, bupa } })

describe("New invoice preview", () => {
  it("prices a cash invoice with 15% VAT rounded per line and the patient pays it all", () => {
    const p = previewOf({ lines: [{ service: svc("A", 10), qty: 3 }, { service: svc("B", 3), qty: 1 }], payer: "cash", vatRule: "standard" })
    assert.equal(p.subtotal, 33)
    assert.equal(p.vat, 4.95)
    assert.equal(p.total, 37.95)
    assert.equal(p.patientShare, 37.95)
    assert.equal(p.insurerShare, 0)
  })

  it("has no VAT for a citizen or a zero-rated patient", () => {
    const p = previewOf({ lines: [{ service: svc("A", 200), qty: 1 }], payer: "cash", vatRule: "citizen" })
    assert.equal(p.vat, 0)
    assert.equal(p.total, 200)
    assert.equal(previewOf({ lines: [{ service: svc("A", 200), qty: 1 }], payer: "cash", vatRule: "zero" }).rate, 0)
  })

  it("makes the company pay everything and the patient nothing", () => {
    const p = previewOf({ lines: [{ service: svc("A", 100), qty: 2 }], payer: "company", vatRule: "standard" })
    assert.equal(p.total, 230)
    assert.equal(p.patientShare, 0)
    assert.equal(p.insurerShare, 230)
  })

  it("leaves a line with no price for the payer out of the sums", () => {
    const p = previewOf({ lines: [{ service: svc("A", 0), qty: 1 }], payer: "cash", vatRule: "standard" })
    assert.equal(p.lines[0].price, null)
    assert.equal(p.total, 0)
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
