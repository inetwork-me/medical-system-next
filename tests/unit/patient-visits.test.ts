import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { listPatientVisits } from "../../src/lib/api/patient-visits.ts"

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

describe("patient visits call", () => {
  it("asks for one page of the patient's visits", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPatientVisits("7", { status: "all", clinic: null }, 1, 10)
    const url = new URL(seen[0], "http://x")
    assert.equal(url.pathname, "/api/patients/7/visits")
    assert.equal(url.searchParams.get("page"), "1")
    assert.equal(url.searchParams.get("per_page"), "10")
    assert.equal(url.searchParams.has("status"), false)
    assert.equal(url.searchParams.has("clinic"), false)
  })

  it("sends the status chip and the clinic to the server", async () => {
    const seen = stub(200, { data: [], meta: {} })
    await listPatientVisits("7", { status: "completed", clinic: 3 }, 2, 10)
    const url = new URL(seen[0], "http://x")
    assert.equal(url.searchParams.get("status"), "completed")
    assert.equal(url.searchParams.get("clinic"), "3")
    assert.equal(url.searchParams.get("page"), "2")
  })

  it("surfaces a file the user may not open as a 404", async () => {
    stub(404, { message: "Not found" })
    await assert.rejects(listPatientVisits("7", { status: "all", clinic: null }, 1, 10), (e: unknown) => e instanceof ApiError && e.status === 404)
  })
})
