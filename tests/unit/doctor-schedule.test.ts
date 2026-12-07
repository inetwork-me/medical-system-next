import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { api } from "../../src/lib/api/client.ts"
import { apiErrorFrom } from "../../src/lib/api/errors.ts"
import { getMoveSlots, saveBookingSettings, saveDoctorHours, toggleDoctorDay } from "../../src/lib/api/doctor-schedule.ts"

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

describe("doctor schedule errors", () => {
  it("keeps the list of affected bookings and the ones with no decision", () => {
    const list = { total: 2, shown: 2, truncated: false, items: [] }
    const e = apiErrorFrom(422, { message: "x", code: "affected_bookings", affected: list, missing: [41, 42] })
    assert.equal(e.code, "affected_bookings")
    assert.deepEqual(e.affected, list)
    assert.deepEqual(e.missing, [41, 42])
  })

  it("keeps the refused shifts of an hours change and does not read them as field errors", () => {
    const e = apiErrorFrom(422, { code: "hours_invalid", errors: [{ weekday: 0, index: 1, kind: "room", room: "201" }] })
    assert.equal(e.code, "hours_invalid")
    assert.equal(e.hoursErrors?.[0].room, "201")
    assert.equal(e.fieldErrors, undefined)
  })

  it("keeps the reason of a refused booking setting", () => {
    const e = apiErrorFrom(422, { code: "settings_refused", field: "visit_min", reason: "no_fit", params: { visit: 45 }, errors: { visit_min: ["English text"] } })
    assert.equal(e.code, "settings_refused")
    assert.deepEqual(e.refusal, { field: "visit_min", reason: "no_fit", params: { visit: 45 } })
  })

  it("reads a booking changed meanwhile by its code", () => {
    assert.equal(apiErrorFrom(409, { code: "stale_appointment" }).code, "stale_appointment")
  })
})

describe("doctor schedule calls", () => {
  it("sends the decisions with a day switch", async () => {
    const seen = stub(200, { data: {} })
    await toggleDoctorDay(7, "mon", false, { choices: [{ appointment_id: 4, version: 1, action: "keep" }], keep_rest: false })
    assert.match(seen[0].url, /\/api\/doctors\/7\/day-toggle$/)
    assert.equal(seen[0].init.method, "PUT")
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { weekday: "mon", on: false, choices: [{ appointment_id: 4, version: 1, action: "keep" }], keep_rest: false })
  })

  it("sends the week, the date and the decisions when hours are saved", async () => {
    const seen = stub(201, { data: {} })
    await saveDoctorHours(7, { applies_from: "2026-12-20", week: { sun: [{ from: "09:00", to: "11:00", room: "101", telehealth: false }] } }, { keep_rest: true })
    assert.equal(seen[0].init.method, "POST")
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { applies_from: "2026-12-20", week: { sun: [{ from: "09:00", to: "11:00", room: "101", telehealth: false }] }, keep_rest: true })
  })

  it("patches only the settings that changed", async () => {
    const seen = stub(200, { data: { booking: {}, moved: 0, kept: 0 } })
    await saveBookingSettings(7, { telehealth: false })
    assert.equal(seen[0].init.method, "PATCH")
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { telehealth: false })
  })

  it("asks for the free times of one booking on one day", async () => {
    const seen = stub(200, { data: { date: "2026-12-20", reason: null, slots: [{ start: "09:00", end: "09:20" }] } })
    const r = await getMoveSlots(7, { date: "2026-12-20", appointment_id: 41 })
    assert.equal(r.data.slots[0].start, "09:00")
    assert.match(seen[0].url, /\/api\/doctors\/7\/move-slots$/)
  })

  it("exports the client", () => {
    assert.equal(typeof api.get, "function")
  })
})
