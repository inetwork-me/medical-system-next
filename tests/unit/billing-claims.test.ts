import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { exportBillingClaims, getBillingClaimsSummary, listBillingClaims, type ApiClaimRow } from "../../src/lib/api/billing-claims.ts"
import { claimAction, claimDetail, claimFilterOf, mayReadInvoice } from "../../src/modules/billing/claims-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const claim = (over: Partial<ApiClaimRow> = {}): ApiClaimRow => ({
  id: 1,
  no: "CLM-26-00001",
  created_at: "2026-11-16T10:40:00+03:00",
  invoice_no: "INV-2611-0001",
  patient: { mrn: "MRN-1", name_en: "Made Up", name_ar: "اسم تجريبي" },
  insurer: { key: "bupa", name_en: "Bupa Arabia", name_ar: "بوبا العربية", short_en: "Bupa", short_ar: "بوبا" },
  amount: 92,
  approved_amount: null,
  status: "ready",
  reason: null,
  preauth_requested_at: null,
  submitted_at: null,
  answered_at: null,
  paid_at: null,
  ...over,
})

const asks = (): { url: string; body: unknown }[] => {
  const sent: { url: string; body: unknown }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null })
    return new Response(JSON.stringify({ data: [], meta: {} }), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return sent
}

describe("claims page (BIL-05)", () => {
  it("asks for the figures, and for the list with only what was chosen", async () => {
    const sent = asks()
    await getBillingClaimsSummary()
    await listBillingClaims({ filter: "all", q: "", page: 1 })
    await listBillingClaims({ filter: "toFix", q: "CLM-26", page: 2 })
    assert.match(sent[0].url, /\/api\/billing\/claims\/summary$/)
    assert.match(sent[1].url, /\/api\/billing\/claims\?page=1$/)
    assert.match(sent[2].url, /\/api\/billing\/claims\?filter=toFix&q=CLM-26&page=2$/)
  })

  it("exports with the filter and names only when asked", async () => {
    const sent = asks()
    await exportBillingClaims({ period: "month", only_filter: true, filter: "ready", q: "", names: false, locale: "ar" })
    assert.match(sent[0].url, /\/api\/billing\/claims\/exports$/)
    assert.deepEqual(sent[0].body, { format: "csv", period: "month", only_filter: true, filter: "ready", q: null, names: false, locale: "ar" })
  })

  it("reads a filter from a link and shows all for an unknown one", () => {
    assert.equal(claimFilterOf("review"), "review")
    assert.equal(claimFilterOf("nonsense"), "all")
    assert.equal(claimFilterOf(null), "all")
  })

  it("says under the status only what is known", () => {
    const at = "2026-11-15T09:00:00+03:00"
    assert.equal(claimDetail(claim()), null)
    assert.equal(claimDetail(claim({ status: "review" })), null)
    assert.deepEqual(claimDetail(claim({ status: "review", submitted_at: at })), { kind: "review", at })
    assert.deepEqual(claimDetail(claim({ status: "approved", answered_at: at })), { kind: "approved", at })
    assert.deepEqual(claimDetail(claim({ status: "approved", answered_at: at, paid_at: at })), { kind: "paid", at })
    assert.deepEqual(claimDetail(claim({ status: "needsPreauth" })), { kind: "needsPreauth" })
    assert.deepEqual(claimDetail(claim({ status: "needsPreauth", preauth_requested_at: at })), { kind: "asked", at })
    assert.equal(claimDetail(claim({ status: "rejected" })), null)
  })

  it("gives each row the action the session may see", () => {
    const all = { edit: true, openInvoice: true, compact: false }
    assert.equal(claimAction(claim({ status: "rejected" }), all), "fix")
    assert.equal(claimAction(claim({ status: "needsPreauth" }), all), "ask")
    assert.equal(claimAction(claim({ status: "needsPreauth", preauth_requested_at: "2026-11-15T09:00:00+03:00" }), all), "view")
    assert.equal(claimAction(claim(), all), "view")
    // Finance reads claims and invoices, and may not fix one. The claims role may fix, and opens the invoice from the claim (D247).
    assert.equal(claimAction(claim({ status: "rejected" }), { ...all, edit: false }), "view")
    assert.equal(claimAction(claim(), { ...all, openInvoice: false }), null)
    assert.equal(claimAction(claim({ status: "rejected" }), { ...all, compact: true }), "fix")
    assert.equal(claimAction(claim({ status: "needsPreauth" }), { ...all, compact: true }), null)
  })

  it("opens the invoice for who reads invoices and for the claims role, not for others", () => {
    const holding = (...names: string[]) => (p: string) => names.includes(p)
    assert.equal(mayReadInvoice(holding("billing.invoices.view")), true)
    assert.equal(mayReadInvoice(holding("billing.claims.view", "billing.invoices.view_from_claim")), true)
    assert.equal(mayReadInvoice(holding("billing.claims.view")), false)
  })
})
