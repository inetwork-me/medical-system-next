import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { riyadhToday, weekdayOf } from "../../src/modules/appointments/new/booking-day.ts"

describe("New appointment day helpers", () => {
  it("takes the Saudi day, not the UTC day", () => {
    // 22:30 UTC on the 9th is 01:30 on the 10th in Riyadh.
    assert.equal(riyadhToday(new Date("2026-12-09T22:30:00Z")), "2026-12-10")
    assert.equal(riyadhToday(new Date("2026-12-10T12:00:00Z")), "2026-12-10")
  })

  it("builds the day from its parts, whatever the machine locale", () => {
    assert.match(riyadhToday(new Date("2026-01-05T00:00:00Z")), /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(riyadhToday(new Date("2026-01-05T00:00:00Z")), "2026-01-05")
  })

  it("numbers the weekdays from Sunday", () => {
    assert.equal(weekdayOf("2026-12-13"), 0)
    assert.equal(weekdayOf("2026-12-11"), 5)
    assert.equal(weekdayOf("2026-12-12"), 6)
  })
})
