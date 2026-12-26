import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { apiErrorFrom } from "../../src/lib/api/errors.ts"
import { archiveClinic, getClinicPausePreview, pauseClinic, resumeClinic, saveClinicSettings } from "../../src/lib/api/clinics.ts"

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

describe("clinic settings errors", () => {
  it("keeps the reason of a refused pause", () => {
    const e = apiErrorFrom(422, { message: "x", code: "from_past" })
    assert.equal(e.status, 422)
    assert.equal(e.reason, "from_past")
  })

  it("has no reason for a plain validation error or a known code", () => {
    assert.equal(apiErrorFrom(422, { message: "x", errors: { name_en: ["taken"] } }).reason, undefined)
    assert.equal(apiErrorFrom(422, { code: "affected_bookings", affected: { total: 1, shown: 1, truncated: false, items: [] } }).reason, undefined)
  })

  it("keeps the list of bookings a pause would leave behind", () => {
    const list = { total: 3, shown: 3, truncated: false, items: [] }
    const e = apiErrorFrom(422, { code: "affected_bookings", affected: list, missing: [1, 2, 3] })
    assert.equal(e.code, "affected_bookings")
    assert.deepEqual(e.affected, list)
  })
})

describe("clinic settings calls", () => {
  it("saves the settings with PATCH on the clinic", async () => {
    const seen = stub(200, { data: { id: 7 } })
    await saveClinicSettings("7", { name_en: "A", name_ar: "ب", specialty_code: "MED-PEDS", head_doctor_id: null, ages_from: null, ages_to: null, floor: null, wing: null, ext: null, whatsapp: null, online_booking: true, walk_ins: false, eyes_tool: false, dental_tool: false })
    assert.equal(seen[0].init.method, "PATCH")
    assert.match(seen[0].url, /\/api\/clinics\/7$/)
    const body = JSON.parse(String(seen[0].init.body))
    assert.equal(body.floor, null)
    assert.equal(body.wing, null)
  })

  it("asks for the preview with the dates in the query", async () => {
    const seen = stub(200, { data: { total: 0, next_days: { days: [], waiting: 0 } } })
    await getClinicPausePreview("7", "2026-12-14", "2026-12-16")
    assert.match(seen[0].url, /\/api\/clinics\/7\/pause-preview\?from=2026-12-14&until=2026-12-16$/)
  })

  it("pauses with a plan only when one is given", async () => {
    const seen = stub(200, { data: { total: 0, moved: 0, cancelled: 0, unplaced: null, plan_run: null } })
    await pauseClinic("7", { from: "2026-12-14", until: "2026-12-16", reason: "leave", notify: false })
    await pauseClinic("7", { from: "2026-12-14", until: "2026-12-16", reason: "other", plan: { mode: "cancel" } })
    assert.equal("plan" in JSON.parse(String(seen[0].init.body)), false)
    assert.deepEqual(JSON.parse(String(seen[1].init.body)).plan, { mode: "cancel" })
    assert.match(seen[0].url, /\/api\/clinics\/7\/pause$/)
  })

  it("resumes and archives on their own paths", async () => {
    const seen = stub(200, { data: {} })
    await resumeClinic("7")
    await archiveClinic("7")
    await archiveClinic("7", { mode: "cancel" })
    assert.match(seen[0].url, /\/api\/clinics\/7\/resume$/)
    assert.match(seen[1].url, /\/api\/clinics\/7\/archive$/)
    assert.deepEqual(JSON.parse(String(seen[1].init.body)), {})
    assert.deepEqual(JSON.parse(String(seen[2].init.body)), { plan: { mode: "cancel" } })
  })
})
