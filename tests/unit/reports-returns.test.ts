import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiOfficialReturn } from "../../src/lib/api/reports-returns.ts"
import { appendReturns, dueOf, periodNumber, periodYear } from "../../src/modules/reports/returns-live.ts"

describe("official returns: due day", () => {
  // 23 November 2026, 12:00 in Riyadh.
  const now = new Date("2026-11-23T09:00:00Z")

  it("marks today and tomorrow while the return still has to go", () => {
    assert.equal(dueOf({ due_date: "2026-11-23", status: "ready" }, now), "today")
    assert.equal(dueOf({ due_date: "2026-11-24", status: "draft" }, now), "tomorrow")
    assert.equal(dueOf({ due_date: "2026-12-10", status: "collecting" }, now), "date")
    assert.equal(dueOf({ due_date: "2026-11-22", status: "draft" }, now), "date")
    assert.equal(dueOf({ due_date: "2026-11-24", status: "submitted" }, now), "date")
  })

  it("follows the Riyadh calendar, not UTC", () => {
    // 21:30 UTC on the 23rd is already the 24th in Riyadh.
    assert.equal(dueOf({ due_date: "2026-11-24", status: "ready" }, new Date("2026-11-23T21:30:00Z")), "today")
  })
})

describe("official returns: periods and further pages", () => {
  it("reads the number and the year of a period code", () => {
    assert.deepEqual(["2026-W47", "2026-W05", "2026-11", "2026-Q4"].map(periodNumber), [47, 5, 11, 4])
    assert.equal(periodYear("2026-W53"), "2026")
  })

  it("does not show a row twice when the pages moved", () => {
    const row = (id: number) => ({ id }) as ApiOfficialReturn
    assert.deepEqual(appendReturns([row(1), row(2)], [row(2), row(3)]).map((r) => r.id), [1, 2, 3])
  })
})
