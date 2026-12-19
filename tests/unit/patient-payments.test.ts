import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { listPayments } from "../../src/lib/api/patient-payments.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

function stub(status: number, body: unknown): string[] {
  const seen: string[] = []
  globalThis.fetch = (async (url: string) => {
    seen.push(url)
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("patient payments call", () => {
  it("asks for the first page of the month with no chip and no search", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPayments({ status: "all", period: "month", q: "", page: 1, per_page: 8 })
    const url = new URL(seen[0], "http://x")
    assert.equal(url.pathname, "/api/payments")
    assert.equal(url.searchParams.get("period"), "month")
    assert.equal(url.searchParams.get("page"), "1")
    assert.equal(url.searchParams.get("per_page"), "8")
    assert.equal(url.searchParams.has("status"), false)
    assert.equal(url.searchParams.has("q"), false)
  })

  it("sends the chip, the period and the search to the server", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPayments({ status: "insurance", period: "week", q: "INV-2611", page: 3, per_page: 8 })
    const url = new URL(seen[0], "http://x")
    assert.equal(url.searchParams.get("status"), "insurance")
    assert.equal(url.searchParams.get("period"), "week")
    assert.equal(url.searchParams.get("q"), "INV-2611")
    assert.equal(url.searchParams.get("page"), "3")
  })

  it("surfaces a missing permission as a 403", async () => {
    stub(403, { message: "Forbidden" })
    await assert.rejects(listPayments({ status: "all", period: "today", q: "", page: 1, per_page: 8 }), (e: unknown) => e instanceof ApiError && e.status === 403)
  })
})
