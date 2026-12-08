import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ApiAwayRow } from "../../src/lib/api/doctor-leave.ts"
import { addDays, awayRows, weekOf } from "../../src/modules/doctors/leave-week.ts"

const doctor = (id: number) => ({ id, name_en: `Dr. ${id}`, name_ar: `د. ${id}`, initials: "D" })
const row = (id: number, d: number, kind: ApiAwayRow["kind"], from: string, to: string): ApiAwayRow => ({ id, doctor: doctor(d), type: "annual", kind, from, to })

describe("Leave board week", () => {
  it("starts on the Sunday on or before today and runs to Thursday", () => {
    // Thursday 10 Dec 2026.
    assert.deepEqual(weekOf("2026-12-10"), ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"])
    // A Sunday starts its own week; a Saturday belongs to the week that just ended.
    assert.equal(weekOf("2026-12-13")[0], "2026-12-13")
    assert.equal(weekOf("2026-12-12")[0], "2026-12-06")
  })

  it("adds days across a month and a year end", () => {
    assert.equal(addDays("2026-12-30", 3), "2027-01-02")
    assert.equal(addDays("2026-03-01", -1), "2026-02-28")
  })

  it("gives one row per doctor, coloured by day, most days away first", () => {
    const week = weekOf("2026-12-10")
    const rows = awayRows(
      [row(1, 7, "training", "2026-12-08", "2026-12-08"), row(2, 9, "leave", "2026-12-01", "2026-12-08"), row(3, 7, "off", "2026-12-10", "2026-12-10"), row(4, 5, "leave", "2026-12-20", "2026-12-21")],
      week
    )
    assert.deepEqual(rows.map((r) => r.doctor.id), [9, 7])
    assert.deepEqual(rows[0].cells, ["leave", "leave", "leave", null, null])
    assert.deepEqual(rows[1].cells, [null, null, "training", null, "off"])
  })

  it("is empty when nobody is away", () => {
    assert.deepEqual(awayRows([], weekOf("2026-12-10")), [])
  })
})
