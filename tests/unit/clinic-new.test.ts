import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createClinic, getClinicFormLists } from "../../src/lib/api/clinics.ts"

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

describe("new clinic calls", () => {
  it("asks for the lists of the session branch, or of the branch picked", async () => {
    const seen = stub(200, { data: { specialties: [], branches: [], branch_id: 2, doctors: [] } })
    await getClinicFormLists()
    await getClinicFormLists("3")
    assert.match(seen[0].url, /\/api\/lookups\/clinic-form$/)
    assert.match(seen[1].url, /\/api\/lookups\/clinic-form\?branch_id=3$/)
  })

  it("sends the branch picked on the form", async () => {
    const seen = stub(201, { data: { id: 9 } })
    await createClinic({ branch_id: 3, name_en: "A", name_ar: "ب", specialty_code: "MED-PEDS", head_doctor_id: 5, ages_from: null, ages_to: null, floor: null, wing: null, ext: null, whatsapp: null, online_booking: true, walk_ins: true, eyes_tool: false, dental_tool: false })
    assert.equal(seen[0].init.method, "POST")
    assert.match(seen[0].url, /\/api\/clinics$/)
    assert.equal(JSON.parse(String(seen[0].init.body)).branch_id, 3)
    assert.equal(JSON.parse(String(seen[0].init.body)).specialty_code, "MED-PEDS")
  })
})
