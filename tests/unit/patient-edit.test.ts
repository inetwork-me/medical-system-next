import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { getPatientEdit, updatePatient, type UpdatePatientInput } from "../../src/lib/api/patient-edit.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

type Seen = { url: string; method: string; body: unknown }
function stub(status: number, body: unknown): Seen[] {
  const seen: Seen[] = []
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen.push({ url, method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  }) as typeof fetch
  return seen
}

const input: UpdatePatientInput = {
  version: "2026-12-06T09:30:12+00:00", name_en: "Test Patient", name_ar: "مريض تجريبي", gender: "male", birth_date: "1990-05-04", birth_estimated: false,
  nationality: "sa", classification: "regular", id_type: "national", id_number: "1000000001", mobile: "0500000001", language: "ar", city: "riyadh",
  district: "Al Olaya", street: "King Fahd Rd", sms_opt_in: true, whatsapp_opt_in: true, payment_type: "self_pay", allergies: [], conditions: [], duplicate_overridden: false,
}

describe("edit patient calls", () => {
  it("reads the form from /api/patients/{id}/edit", async () => {
    const seen = stub(200, { data: { id: 7 } })
    await getPatientEdit("7")
    assert.equal(new URL(seen[0].url, "http://x").pathname, "/api/patients/7/edit")
    assert.equal(seen[0].method, "GET")
  })

  it("saves with a PUT that carries the version that was read", async () => {
    const seen = stub(200, { data: { id: 7, version: "v2", changed: ["street"], tags: [] } })
    await updatePatient("7", input)
    assert.equal(new URL(seen[0].url, "http://x").pathname, "/api/patients/7")
    assert.equal(seen[0].method, "PUT")
    assert.equal((seen[0].body as UpdatePatientInput).version, input.version)
  })

  it("surfaces a stale file as a 409 the screen can tell from other failures", async () => {
    stub(409, { message: "changed", code: "stale_file" })
    await assert.rejects(updatePatient("7", input), (e: unknown) => e instanceof ApiError && e.status === 409)
  })

  it("hands the matches of a duplicate back", async () => {
    stub(422, { message: "dup", code: "duplicate_found", data: [{ id: 3, mrn: "M-3", name_en: "A", name_ar: "ب", matched_on: "national_id", last_visit_at: null, branch: null }] })
    await assert.rejects(updatePatient("7", input), (e: unknown) => e instanceof ApiError && e.code === "duplicate_found" && e.matches?.[0].id === 3)
  })
})
