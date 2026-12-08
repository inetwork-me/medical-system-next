import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { hoursText, leaveRangeText } from "../../src/modules/appointments/schedules/hours-text.ts"

const dates = { dayMonth: (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` }

describe("Doctor schedules text", () => {
  it("shows the first start to the last end, whole hours without minutes", () => {
    assert.equal(hoursText([{ from: "08:00", to: "12:00" }, { from: "13:00", to: "16:00" }]), "08-16")
    assert.equal(hoursText([{ from: "08:30", to: "14:00" }]), "08:30-14")
    assert.equal(hoursText([]), "")
  })

  it("writes a one-day leave as one date", () => {
    assert.equal(leaveRangeText(dates, "2026-06-26", "2026-06-26"), "26/6")
  })

  it("writes a leave inside one month with the day first", () => {
    assert.equal(leaveRangeText(dates, "2026-12-22", "2026-12-24"), "22–24/12")
    assert.equal(leaveRangeText(dates, "2026-12-30", "2027-01-02"), "30/12–2/1")
  })
})
