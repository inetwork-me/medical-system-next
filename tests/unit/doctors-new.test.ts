import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { createDoctor, getDoctorFormLists } from "../../src/lib/api/doctors.ts"
import { apiErrorFrom } from "../../src/lib/api/errors.ts"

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

describe("Add doctor API client (DOC-02)", () => {
  it("reads the form lists with one GET", async () => {
    const seen = stub(200, { data: { specialties: [], nationalities: [], languages: [], clinics: [] } })
    const res = await getDoctorFormLists()
    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, "/api/lookups/doctor-form")
    assert.equal(seen[0].init.method, "GET")
    assert.deepEqual(res.data.clinics, [])
  })

  it("saves with one POST of the form and never sends a branch", async () => {
    const seen = stub(201, { data: { id: 41 } })
    await createDoctor({
      name_en: "Khaled Mansour",
      name_ar: "خالد منصور",
      gender: "male",
      birth_date: "1984-05-12",
      languages: ["ar"],
      specialty_id: 3,
      grade: "consultant",
      scfhs: "RM-10-0045821",
      main_clinic_id: 7,
      accepts_online: true,
      accepts_new: true,
      work_email: "khaled@clinic.test",
      system_role: "doctor",
      e_prescribing: true,
    })
    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, "/api/doctors")
    assert.equal(seen[0].init.method, "POST")
    const body = JSON.parse(String(seen[0].init.body))
    assert.equal(body.scfhs, "RM-10-0045821")
    assert.equal("branch_id" in body, false)
  })

  it("keeps the field errors of a 422 and types a full plan by its code", () => {
    const bad = apiErrorFrom(422, { message: "x", errors: { scfhs: ["used"], ext: ["used"] } })
    assert.equal(bad.code, "validation")
    assert.deepEqual(Object.keys(bad.fieldErrors ?? {}), ["scfhs", "ext"])
    const full = apiErrorFrom(422, { message: "Your plan allows 5 users.", code: "user_limit_reached", limit: 5 })
    assert.equal(full.code, "user_limit_reached")
  })
})
