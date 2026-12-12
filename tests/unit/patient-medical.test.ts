import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { getPatientMedical, prescribeMedicine, searchMedicines } from "../../src/lib/api/patient-medical.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; method: string; body: unknown }

function stub(status: number, body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    seen.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : null })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("patient medical calls", () => {
  it("reads the whole tab in one request", async () => {
    const seen = stub(200, { data: {}, meta: {} })
    await getPatientMedical("7")
    assert.equal(seen.length, 1)
    assert.equal(new URL(seen[0].url, "http://x").pathname, "/api/patients/7/medical")
  })

  it("sends the prescription with duration, refills and instructions", async () => {
    const seen = stub(201, { data: {} })
    await prescribeMedicine("7", { medicine_id: 4, dose: "1 tablet", frequency: "as_needed", days: 14, refills: 2, instructions: "After food" })
    assert.equal(seen[0].method, "POST")
    assert.equal(new URL(seen[0].url, "http://x").pathname, "/api/patients/7/prescriptions")
    assert.deepEqual(seen[0].body, { medicine_id: 4, dose: "1 tablet", frequency: "as_needed", days: 14, refills: 2, instructions: "After food" })
  })

  it("turns the allergy clash into an error that names the allergy", async () => {
    stub(422, { code: "allergy_clash", errors: { medicine_id: ["allergy"] }, allergy: { name: "Penicillin" } })
    await assert.rejects(
      prescribeMedicine("7", { medicine_id: 4, dose: "1", frequency: "once", days: 7, refills: 0, instructions: null }),
      (e: unknown) => e instanceof ApiError && e.status === 422 && e.code === "allergy_clash" && e.allergy === "Penicillin",
    )
  })

  it("searches the catalogue and leaves the text out when it is empty", async () => {
    const seen = stub(200, { data: [] })
    await searchMedicines("  ")
    await searchMedicines("amox")
    assert.equal(new URL(seen[0].url, "http://x").searchParams.has("q"), false)
    assert.equal(new URL(seen[1].url, "http://x").searchParams.get("q"), "amox")
    assert.equal(new URL(seen[1].url, "http://x").pathname, "/api/lookups/drugs")
  })

  it("surfaces a missing permission as a 403", async () => {
    stub(403, { message: "Forbidden" })
    await assert.rejects(getPatientMedical("7"), (e: unknown) => e instanceof ApiError && e.status === 403)
  })
})
