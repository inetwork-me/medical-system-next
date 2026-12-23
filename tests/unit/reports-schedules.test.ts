import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiReportScheduleRow } from "../../src/lib/api/reports-schedules.ts"
import { appendRows, nextSendOf, pickTyped, saveProblem } from "../../src/modules/reports/schedules-live.ts"

describe("reports schedules: next send", () => {
  // 20 December 2026, 12:00 in Riyadh.
  const now = new Date("2026-12-20T09:00:00Z")

  it("reads today and tomorrow by the Riyadh date", () => {
    assert.deepEqual(nextSendOf("2026-12-20T17:00:00Z", now), { kind: "today", day: "2026-12-20", time: "20:00" })
    assert.deepEqual(nextSendOf("2026-12-21T04:00:00Z", now), { kind: "tomorrow", day: "2026-12-21", time: "07:00" })
    // 21:30 UTC today is already tomorrow in Riyadh.
    assert.equal(nextSendOf("2026-12-20T21:30:00Z", now).kind, "tomorrow")
  })

  it("is a date after that", () => {
    assert.deepEqual(nextSendOf("2027-01-01T06:00:00Z", now), { kind: "date", day: "2027-01-01", time: "09:00" })
  })
})

describe("reports schedules: adding someone", () => {
  const p = (id: number) => ({ id, name: `Person ${id}`, initials: "P", role: null })

  it("adds the first match that is not on the list", () => {
    assert.deepEqual(pickTyped("per", [p(1), p(2)], [1]), { add: p(2) })
  })
  it("says when everyone found is on the list, or the exact address is", () => {
    assert.deepEqual(pickTyped("per", [p(1)], [1]), { error: "already" })
    assert.deepEqual(pickTyped("one@staff.test", [p(1), p(2)], [1]), { error: "already" })
  })
  it("refuses an email no member of staff has, and other text without a match", () => {
    assert.deepEqual(pickTyped("someone@example.test", [], []), { error: "staffOnly" })
    assert.deepEqual(pickTyped("nobody", [], []), { error: "addError" })
  })
})

describe("reports schedules: further pages and refused saves", () => {
  it("does not show a row twice when the pages moved", () => {
    const row = (id: number) => ({ id }) as ApiReportScheduleRow
    assert.deepEqual(appendRows([row(3), row(2)], [row(2), row(1)]).map((r) => r.id), [3, 2, 1])
  })
  it("names the reason the API gave", () => {
    assert.equal(saveProblem({ target: ["x"] }), "taken")
    assert.equal(saveProblem({ "recipients.1": ["x"] }), "gone")
    assert.equal(saveProblem({ bounced: ["x"] }), "bounced")
    assert.equal(saveProblem({ time: ["x"] }), null)
    assert.equal(saveProblem(undefined), null)
  })
})
