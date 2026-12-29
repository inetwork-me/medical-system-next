import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { ApiInvoice } from "../../src/lib/api/billing-invoice.ts"
import { cardBrandOf, creditedPositions, previewCredit, refundMethodsFor } from "../../src/modules/billing/credit-preview.ts"

const line = (position: number, total: number) => ({ position, service_code: null, item_en: "Item", item_ar: "بند", qty: 1, price: total / 1.15, vat_rate: 0.15, vat_rule: null, net: total / 1.15, vat: total - total / 1.15, total, source: null })

function invoice(over: Partial<ApiInvoice> & { paid?: number; method?: string } = {}): ApiInvoice {
  const { paid = 100, method = "cash", ...rest } = over
  return {
    id: 1,
    no: "INV-2612-0001",
    payer: { key: "cash", name_en: "Cash", name_ar: "نقدي", company: false },
    copay: { pct: 100, cap: null },
    lines: [line(0, 115), line(1, 115)],
    totals: { subtotal: 200, vat: 30, total: 230, insurer_share: 0, patient_share: 230, paid, refunded: 0, credited: 0, balance: 230 - paid, vat_rate: 0.15, capped: false, net: { total: 230, insurer: 0, patient: 230 } },
    payments: paid > 0 ? [{ id: 1, amount: paid, method, terminal: null, approval_code: null, last4: null, sms_receipt: false, paid_at: "2026-12-01T10:00:00+03:00", by_name: null }] : [],
    credits: [],
    ...rest,
  } as unknown as ApiInvoice
}

describe("credit note preview", () => {
  it("leaves the patient owing when less was paid than the new share", () => {
    const a = previewCredit(invoice(), [0])
    assert.equal(a.total, 115)
    assert.equal(a.patient, 115)
    assert.equal(a.after.patient, 115)
    assert.equal(a.refund, 0)
    assert.equal(a.owes, 15)
  })

  it("refunds what was paid above the new share", () => {
    const a = previewCredit(invoice({ paid: 230 }), [0, 1])
    assert.equal(a.refund, 230)
    assert.equal(a.owes, 0)
  })

  it("splits an insured credit by the co-pay rule on what remains", () => {
    const inv = invoice({ paid: 46, payer: { key: "bupa", name_en: "Bupa", name_ar: "بوبا", company: false, account: false, vat_number: null }, copay: { pct: 20, cap: null } })
    inv.totals.net = { total: 230, insurer: 184, patient: 46 }
    const a = previewCredit(inv, [0])
    assert.equal(a.total, 115)
    assert.equal(a.patient, 23)
    assert.equal(a.insurer, 92)
    assert.equal(a.refund, 23)
    assert.equal(a.pctSplit, true)
  })

  it("does not count a refund that already waits for approval", () => {
    const inv = invoice({ paid: 230 })
    inv.credits = [{ cn_no: "CN-2612-0001", lines: [0], total: 115, discount: 0, refund: 0, pending: 115 }]
    const a = previewCredit(inv, [1])
    assert.equal(a.paid, 115)
  })
})

describe("credit note helpers", () => {
  it("lists the positions an earlier credit note took", () => {
    const inv = invoice()
    inv.credits = [{ cn_no: "CN-1", lines: [1], total: 115, discount: 0, refund: 0, pending: 0 }]
    assert.deepEqual([...creditedPositions(inv)], [1])
  })

  it("offers card only when a card payment exists", () => {
    assert.deepEqual(refundMethodsFor(invoice()), ["cash", "transfer", "visitCredit"])
    assert.deepEqual(refundMethodsFor(invoice({ method: "mada" })), ["card", "transfer", "visitCredit"])
    assert.equal(cardBrandOf(invoice({ method: "mada" })), "mada")
    assert.equal(cardBrandOf(invoice()), null)
  })
})
