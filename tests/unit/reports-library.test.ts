import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { lastRunOf, weekdayName } from "../../src/modules/reports/library-live.ts"

describe("reports library: last run", () => {
  // 20 December 2026, 12:00 in Riyadh (UTC+3) is 09:00 UTC.
  const now = new Date("2026-12-20T09:00:00Z")

  it("reads today and yesterday by the Riyadh date, with the Riyadh time", () => {
    assert.deepEqual(lastRunOf("2026-12-20T05:00:00Z", now), { kind: "today", time: "08:00" })
    assert.deepEqual(lastRunOf("2026-12-19T20:00:00Z", now), { kind: "yesterday", time: "23:00" })
  })

  it("uses the Riyadh day, not the UTC day, around midnight", () => {
    // 21:30 UTC on the 19th is 00:30 on the 20th in Riyadh: today.
    assert.deepEqual(lastRunOf("2026-12-19T21:30:00Z", now), { kind: "today", time: "00:30" })
  })

  it("falls back to a date for older runs", () => {
    assert.equal(lastRunOf("2026-11-20T05:00:00Z", now).kind, "date")
  })
})

describe("reports library: weekly schedule day", () => {
  it("counts from Sunday", () => {
    assert.equal(weekdayName(0, "en"), "Sunday")
    assert.equal(weekdayName(4, "en"), "Thursday")
  })
})
