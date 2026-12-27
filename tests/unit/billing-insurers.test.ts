import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { afterEach, describe, it } from "node:test"

import { listBillingInsurers, type ApiInsurerCard } from "../../src/lib/api/billing-insurers.ts"
import { downloadInsurerDocument, getBillingInsurer, uploadInsurerDocument, type ApiInsurerPageDocument } from "../../src/lib/api/billing-insurer.ts"
import { chartTop, paperProblem, preauthText } from "../../src/modules/billing/insurer-rules.ts"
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
    const tabs = (...held: string[]) => billingTabs((p) => held.includes(p))
    // The claims role opens an invoice from its claim, and still sees neither Overview nor Invoices (D247).
    assert.deepEqual(tabs("billing.claims.view", "billing.invoices.view_from_claim"), ["claims"])
    assert.deepEqual(tabs("billing.overview.view", "billing.invoices.view"), ["overview", "invoices"])
    assert.deepEqual(tabs("billing.overview.view", "billing.invoices.view", "billing.claims.view", "billing.insurers.view", "billing.contracts.view"), ["overview", "invoices", "claims", "insurers", "contracts"])
    assert.deepEqual(tabs("billing.contracts.view.own"), ["contracts"])
    assert.deepEqual(billingTabs(() => false), [])
  })
})

describe("insurer page (BIL-07)", () => {
  const paper: ApiInsurerPageDocument = {
    id: 9,
    kind: "other",
    title: { en: "Letter", ar: "Letter" },
    format: "PDF",
    pages: null,
    detail: null,
    valid_to: null,
    signed_via_nafath_at: null,
    status: "checking",
    uploaded_at: "2026-11-16",
  }

  it("reads the page in one call, sends the file alone and downloads by insurer and paper", async () => {
    const calls: { url: string; init: RequestInit }[] = []
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init })
      if (String(url).endsWith("/file")) return new Response("%PDF-", { status: 200, headers: { "Content-Type": "application/pdf" } })
      return new Response(JSON.stringify({ data: paper }), { status: init.method === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } })
    }) as typeof fetch

    await getBillingInsurer(4)
    const up = await uploadInsurerDocument(4, new File(["x"], "Letter.pdf", { type: "application/pdf" }))
    const file = await downloadInsurerDocument(4, 9)

    assert.deepEqual(
      calls.map((c) => c.url.replace(/^.*(?=\/api\/)/, "")),
      ["/api/billing/insurers/4", "/api/billing/insurers/4/documents", "/api/billing/insurers/4/documents/9/file"]
    )
    const body = calls[1].init.body
    assert.ok(body instanceof FormData)
    assert.deepEqual([...body.keys()], ["file"])
    assert.equal(up.data.status, "checking")
    assert.equal(await file.text(), "%PDF-")
  })

  it("refuses a type the page does not offer and a file over 10 MB before sending it", () => {
    assert.equal(paperProblem({ name: "Letter.PDF", size: 10 * 1024 * 1024 }), null)
    assert.equal(paperProblem({ name: "Prices.xlsx", size: 1 }), null)
    assert.equal(paperProblem({ name: "notes.txt", size: 1 }), "type")
    assert.equal(paperProblem({ name: "pdf", size: 1 }), "type")
    assert.equal(paperProblem({ name: "Letter.pdf", size: 10 * 1024 * 1024 + 1 }), "size")
  })

  it("scales the chart to three round steps that hold the largest month", () => {
    assert.equal(chartTop([245, 262, 288]), 300)
    assert.equal(chartTop([300]), 300)
    assert.equal(chartTop([301]), 600)
    assert.equal(chartTop([0.092]), 0.15)
    assert.equal(chartTop([0.3]), 0.3)
    assert.equal(chartTop([28]), 30)
    assert.equal(chartTop([0, 0]), 3)
    assert.equal(chartTop([]), 3)
  })

  it("names every pre-authorization rule of the agreement", () => {
    assert.equal(preauthText({ above: 1500, imaging: true, dental: false }), "preauthBoth")
    assert.equal(preauthText({ above: 1500, imaging: true, dental: true }), "preauthAll")
    assert.equal(preauthText({ above: 500, dental: true }), "preauthAmountDental")
    assert.equal(preauthText({ above: null, imaging: true, dental: true }), "preauthImagingDental")
    assert.equal(preauthText({ above: null, imaging: false, dental: true }), "preauthDental")
    assert.equal(preauthText({ above: 0 }), "preauthAmount")
    assert.equal(preauthText({ imaging: true }), "preauthImaging")
    assert.equal(preauthText({ above: null, imaging: false, dental: false }), "preauthNone")
  })

  it("holds the same keys and arguments in both languages", () => {
    const read = (l: string) => JSON.parse(readFileSync(new URL(`../../messages/${l}/billing.json`, import.meta.url), "utf8")).insurer as Record<string, unknown>
    const flat = (o: Record<string, unknown>, at = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${at}${k}:${[...new Set([...v.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort().join(",")}`] : flat(v as Record<string, unknown>, `${at}${k}.`)))
    assert.deepEqual(flat(read("ar")).sort(), flat(read("en")).sort())
  })
})
