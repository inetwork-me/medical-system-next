import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createBranch, listBranches, patchBranch, statusMoves } from "../../src/lib/api/branches.ts"
import { ApiError, apiErrorFrom } from "../../src/lib/api/errors.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; init: RequestInit }
function stub(status: number, body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("Settings > Branches API client", () => {
  it("reads the list with one GET", async () => {
    const seen = stub(200, { data: [], meta: { branch_limit: null } })
    const res = await listBranches()
    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, "/api/settings/branches")
    assert.equal(seen[0].init.method, "GET")
    assert.deepEqual(res.meta, { branch_limit: null })
  })

  it("adds with POST and edits with PATCH on the branch id", async () => {
    const seen = stub(201, { data: {} })
    await createBranch({ name: "Diriyah", city: "Riyadh", copy_modules: true })
    assert.equal(seen[0].init.method, "POST")
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { name: "Diriyah", city: "Riyadh", copy_modules: true })
    await patchBranch(7, { status: "open", opens: "08:00", closes: "22:00" })
    assert.equal(seen[1].url, "/api/settings/branches/7")
    assert.equal(seen[1].init.method, "PATCH")
  })

  it("types the plan limit by its code and keeps the field errors of a 422", () => {
    const limit = apiErrorFrom(422, { message: "Your plan allows 5 branches. Go to Plan to add more.", code: "branch_limit_reached", limit: 5 })
    assert.equal(limit.code, "branch_limit_reached")
    const bad = apiErrorFrom(422, { message: "x", errors: { name: ["used"] } })
    assert.ok(bad instanceof ApiError)
    assert.equal(bad.code, "validation")
    assert.deepEqual(bad.fieldErrors, { name: ["used"] })
  })
})

describe("status moves offered by Edit", () => {
  it("lets a draft open, an open branch close and a closed branch reopen", () => {
    assert.deepEqual(statusMoves("draft", false), ["draft", "open"])
    assert.deepEqual(statusMoves("open", false), ["open", "closed"])
    assert.deepEqual(statusMoves("closed", false), ["closed", "open"])
  })

  it("never offers Closed for the main branch", () => {
    assert.deepEqual(statusMoves("open", true), ["open"])
  })
})
