import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { listBillingInsurers, type ApiInsurerCard } from "../../src/lib/api/billing-insurers.ts"
import { billingTabs, sortInsurers } from "../../src/modules/billing/insurers-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const card = (id: number, en: string, ar: string): ApiInsurerCard => ({
  id,
  key: `k${id}`,
  initials: "TS",
  name: { en, ar },
  agreement_no: `AGR-${id}`,
  status: "active",
  days_left: 200,
  valid_to: "2027-12-31",
  discount_pct: 12.5,
  payment_days: 45,
  owed: null,
  approved_pct: null,
})

describe("insurers page (BIL-06)", () => {
  it("asks for the list once, with no query", async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(String(url))
      return new Response(JSON.stringify({ data: [], meta: { agreements: 0, owed_total: null } }), { status: 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch
    const res = await listBillingInsurers()
    assert.equal(urls.length, 1)
    assert.match(urls[0], /\/api\/billing\/insurers$/)
    assert.equal(res.meta.owed_total, null)
  })

  it("orders the cards by the name on the screen and leaves the answer as it was", () => {
    const rows = [card(1, "Alpha", "ياء"), card(2, "beta", "ألف")]
    assert.deepEqual(sortInsurers([...rows].reverse(), "en").map((i) => i.id), [1, 2])
    assert.deepEqual(sortInsurers(rows, "ar").map((i) => i.id), [2, 1])
    assert.deepEqual(rows.map((i) => i.id), [1, 2])
  })

  it("opens the Insurers tab on its own permission, not on the invoice one", () => {
    const tabs = (...held: string[]) => billingTabs((p) => held.includes(p), true)
    // The claims role opens an invoice from its claim, and still sees neither Overview nor Invoices (D247).
    assert.deepEqual(tabs("billing.claims.view", "billing.invoices.view_from_claim"), ["claims", "contracts"])
    assert.deepEqual(tabs("billing.invoices.view"), ["overview", "invoices", "contracts"])
    assert.deepEqual(tabs("billing.invoices.view", "billing.claims.view", "billing.insurers.view"), ["overview", "invoices", "claims", "insurers", "contracts"])
    assert.deepEqual(tabs("billing.claims.view"), ["claims", "contracts"])
    assert.deepEqual(billingTabs(() => false, false), [])
  })
})
