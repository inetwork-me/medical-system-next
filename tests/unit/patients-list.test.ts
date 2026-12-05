import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { archivePatient, banPatient, countPatients, exportPatients, listPatients, setPatientVip } from "../../src/lib/api/patients-list.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; method: string; body: unknown }
function stub(body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

describe("patients list calls", () => {
  it("sends the screen's filters under the API's names and leaves the empty ones out", async () => {
    const seen = stub({ data: [], meta: {} })
    await listPatients({ q: " sara ", chip: "vip", gender: "female", ageFrom: 20, ageTo: 40, region: "riyadh", branch: 3, from: "2026-01-01", to: "2026-02-01", tags: ["vip", "banned"] }, 2, 8)
    const url = new URL(seen[0].url, "http://x")
    assert.equal(url.pathname, "/api/patients")
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      q: "sara",
      chip: "vip",
      gender: "female",
      age_from: "20",
      age_to: "40",
      region: "riyadh",
      branch: "3",
      seen_from: "2026-01-01",
      seen_to: "2026-02-01",
      tags: "vip,banned",
      page: "2",
      per_page: "8",
    })
  })

  it("does not send the All chip, an empty search or empty tags", async () => {
    const seen = stub({ data: { count: 4 } })
    await countPatients({ q: "  ", chip: "all", tags: [] })
    assert.equal(seen[0].url, "/api/patients/count")
  })

  it("posts the export with the filters, the format, the columns and the period", async () => {
    const seen = stub({ data: [], meta: { count: 0 } })
    await exportPatients({ region: "jeddah" }, { format: "csv", columns: ["name", "tags"], periodFrom: "2026-03-01" })
    assert.equal(seen[0].method, "POST")
    assert.deepEqual(seen[0].body, { region: "jeddah", format: "csv", columns: ["name", "tags"], period_from: "2026-03-01" })
  })

  it("sends the row-menu actions on the numeric patient id", async () => {
    const seen = stub({ data: {} })
    await setPatientVip(12, true)
    await banPatient(12, { reason: "no_shows", note: "three in a row" })
    await archivePatient(12)
    assert.deepEqual(
      seen.map((s) => [s.method, s.url, s.body]),
      [
        ["PATCH", "/api/patients/12/tags", { vip: true }],
        ["POST", "/api/patients/12/ban", { reason: "no_shows", note: "three in a row" }],
        ["POST", "/api/patients/12/archive", { acknowledge: true }],
      ]
    )
  })
})
