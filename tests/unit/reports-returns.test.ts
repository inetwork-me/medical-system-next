import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiOfficialReturn } from "../../src/lib/api/reports-returns.ts"
import { appendReturns, daysLeft, dueOf, explainedOf, filledOf, periodNumber, periodYear, returnFrom, signedPercent, stepsDone } from "../../src/modules/reports/returns-live.ts"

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

describe("one official return", () => {
  it("counts a signed return as three steps: it still waits to be submitted", () => {
    assert.deepEqual((["collecting", "draft", "ready", "signed", "submitted"] as const).map(stepsDone), [0, 2, 2, 3, 4])
  })

  it("counts the days left in Riyadh, below zero once the due day has passed", () => {
    // 21:30 UTC on the 23rd is already the 24th in Riyadh.
    const now = new Date("2026-11-23T21:30:00Z")
    assert.deepEqual(["2026-11-24", "2026-11-25", "2026-12-10", "2026-11-20"].map((d) => daysLeft(d, now)), [0, 1, 16, -4])
  })

  it("prints a change with its sign and no decimals", () => {
    assert.deepEqual([6.2, -2, 0.3, -31.5].map(signedPercent), ["+6%", "−2%", "0%", "−31%"])
  })

  it("counts a zero as a filled figure and a missing one as not", () => {
    assert.equal(filledOf([{ value: 0 }, { value: null }, { value: 8412 }]), 2)
    assert.equal(explainedOf([{ note: "Flu season" }, { note: null }]), 1)
  })

  it("goes back only to a return the API knows by number", () => {
    assert.deepEqual(["12", "moh-monthly-2611", "0", "", null, undefined].map(returnFrom), [12, null, null, null, null, null])
  })
})
