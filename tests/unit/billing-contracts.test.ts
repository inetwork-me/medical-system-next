import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { exportBillingContracts, listBillingContracts, type ApiContractRow } from "../../src/lib/api/billing-contracts.ts"
import { appendContractRows, contractAction, mayReadContracts } from "../../src/modules/billing/contracts-rules.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

const row = (no: string, over: Partial<ApiContractRow> = {}): ApiContractRow => ({
  no,
  kind: "staff",
  party: { initials: "TS", name: { en: "Test Staff", ar: "موظف تجريبي" }, role: { en: "Nurse", ar: "ممرض" } },
  start: "2026-01-01",
  end: "2026-12-31",
  signed: 2,
  signers: 2,
  status: "signed",
  days_left: null,
  ...over,
})

const holds =
  (...held: string[]) =>
  (p: string) =>
    held.includes(p)

describe("contracts page (BIL-08)", () => {
  it("asks for one page with the filter, the search and the step", async () => {
    const urls: URL[] = []
    globalThis.fetch = (async (url: string) => {
      urls.push(new URL(String(url), "http://api.test"))
      return new Response(JSON.stringify({ data: [], meta: { page: 2, per_page: 6, total: 0, last_page: 1, counts: { all: 0, staff: 0, partner: 0, insurer: 0, toSign: 0 } } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    }) as typeof fetch
    await listBillingContracts({ filter: "toSign", q: "50% & co", page: 2, perPage: 6 })
    assert.equal(urls.length, 1)
    assert.equal(urls[0].pathname, "/api/billing/contracts")
    assert.deepEqual(
      ["filter", "q", "page", "per_page"].map((k) => urls[0].searchParams.get(k)),
      ["toSign", "50% & co", "2", "6"]
    )
  })

  it("exports with the filter of the list, and with none for All", async () => {
    const bodies: unknown[] = []
    globalThis.fetch = (async (_: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return new Response("x", { status: 200, headers: { "Content-Type": "text/csv" } })
    }) as typeof fetch
    await exportBillingContracts({ period: "month", only_filter: true, filter: "partner", q: "lab", locale: "ar" })
    await exportBillingContracts({ period: "year", only_filter: false, filter: "all", q: "", locale: "en" })
    assert.deepEqual(bodies, [
      { format: "csv", period: "month", only_filter: true, filter: "partner", q: "lab", locale: "ar" },
      { format: "csv", period: "year", only_filter: false, filter: null, q: null, locale: "en" },
    ])
  })

  it("offers Sign only on your turn and with the signing permission", () => {
    const mine = row("A", { status: "awaitingYou" })
    assert.equal(contractAction(mine, holds("billing.contracts.sign")), "sign")
    assert.equal(contractAction(mine, holds("billing.contracts.view")), "open")
    assert.equal(contractAction(row("B", { status: "awaitingThem" }), holds("billing.contracts.sign")), "open")
  })

  it("offers Renew on an ending contract to who drafts its type", () => {
    const hr = holds("billing.templates.create", "billing.templates.draft_staff")
    assert.equal(contractAction(row("A", { status: "ending" }), hr), "renew")
    assert.equal(contractAction(row("B", { status: "ending", kind: "partner" }), hr), "open")
    assert.equal(contractAction(row("C"), hr), "open")
    assert.equal(contractAction(row("D", { status: "ending" }), holds("billing.contracts.sign")), "open")
  })

  it("opens to who reads all contracts or their own one", () => {
    assert.equal(mayReadContracts(holds("billing.contracts.view")), true)
    assert.equal(mayReadContracts(holds("billing.contracts.view.own")), true)
    assert.equal(mayReadContracts(holds("billing.view", "billing.contracts.create")), false)
  })

  it("adds the next page without showing a contract twice", () => {
    assert.deepEqual(
      appendContractRows([row("A"), row("B")], [row("B"), row("C")]).map((r) => r.no),
      ["A", "B", "C"]
    )
  })
})
