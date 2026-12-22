import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { canRun, cfgOfDefinition, definitionOf, groupingsOf, measuresOf, newLiveReport, previewKey, sameDefinition, withLiveSource, withMeasure } from "../../src/modules/reports/builder-live.ts"
import { isLiveScope, liveToday } from "../../src/modules/reports/operations-range.ts"

/** The catalog as the API sends it: two sources run, claims waits for its data. */
const CATALOG = [
  {
    id: "appointments",
    available: true,
    measures: [
      { id: "noShowRate", available: true, groups: ["clinic", "doctor", "hour"] },
      { id: "revenueMissed", available: false, groups: [] },
      { id: "roomsInUse", available: true, groups: ["clinic"] },
    ],
    groups: ["clinic", "doctor", "hour"],
    folder: "operations" as const,
    status: true,
  },
  {
    id: "visits",
    available: true,
    measures: [
      { id: "newPatients", available: false, groups: [] },
      { id: "visits", available: true, groups: ["clinic", "doctor", "hour", "insurer"] },
      { id: "avgVisit", available: true, groups: ["clinic", "doctor", "insurer"] },
    ],
    groups: ["clinic", "doctor", "hour", "insurer"],
    folder: "operations" as const,
    status: false,
  },
  { id: "claims", available: false, measures: [{ id: "claimRejections", available: false, groups: [] }], groups: ["insurer", "clinic", "doctor"], folder: "finance" as const, status: false },
]

describe("report builder: what the steps offer", () => {
  it("lists every measure and grouping, the ones without data switched off", () => {
    assert.deepEqual(measuresOf(CATALOG, "appointments"), [
      { id: "noShowRate", available: true },
      { id: "revenueMissed", available: false },
      { id: "roomsInUse", available: true },
    ])
    assert.deepEqual(
      groupingsOf(CATALOG, "appointments", "roomsInUse").map((g) => [g.id, g.available]),
      [
        ["clinic", true],
        ["doctor", false],
        ["hour", false],
      ]
    )
  })

  it("does not run a report whose source, measure or grouping is not connected", () => {
    const c = newLiveReport()
    assert.equal(canRun(CATALOG, c), true)
    assert.equal(canRun(CATALOG, { ...c, source: "claims", measure: "claimRejections", groupBy: "insurer" }), false)
    assert.equal(canRun(CATALOG, { ...c, measure: "roomsInUse", thenBy: "hour" }), false)
  })
})

describe("report builder: changing a step", () => {
  it("opens on the no-show rate by clinic, this month so far, in the user's own branch", () => {
    const c = newLiveReport()
    const today = liveToday()
    assert.deepEqual([c.source, c.measure, c.groupBy, c.thenBy, c.chart, c.dated, c.status], ["appointments", "noShowRate", "clinic", "none", "bars", true, true])
    assert.deepEqual([c.filters.period, c.filters.from, c.filters.to, c.filters.branch], ["month", `${today.slice(0, 8)}01`, today, "session"])
  })

  it("keeps what fits when the source changes and picks the first measure that runs", () => {
    const c = withLiveSource(CATALOG, { ...newLiveReport(), groupBy: "hour", thenBy: "doctor" }, "visits")
    assert.deepEqual([c.source, c.measure, c.groupBy, c.thenBy, c.status], ["visits", "visits", "hour", "doctor", false])
    const back = withLiveSource(CATALOG, { ...c, groupBy: "insurer", thenBy: "clinic" }, "appointments")
    assert.deepEqual([back.measure, back.groupBy, back.thenBy], ["noShowRate", "clinic", "none"])
  })

  it("drops a grouping the new measure cannot run with", () => {
    const c = withMeasure(CATALOG, { ...newLiveReport(), groupBy: "hour", thenBy: "clinic" }, "roomsInUse")
    assert.deepEqual([c.measure, c.groupBy, c.thenBy], ["roomsInUse", "clinic", "none"])
  })
})

describe("report builder: the definition", () => {
  it("sends None as null and a preset on today's dates, and comes back the same", () => {
    const c = newLiveReport()
    const old = { ...c, filters: { ...c.filters, from: "2020-01-01", to: "2020-01-31" } }
    const d = definitionOf(old)
    assert.equal(d.then_by, null)
    assert.deepEqual([d.filters.from, d.filters.to], [c.filters.from, c.filters.to])
    assert.deepEqual(cfgOfDefinition(definitionOf(c)), c)
    assert.equal(sameDefinition(old, c), true)
  })

  it("asks for a new preview for another figure, not for another chart", () => {
    const c = newLiveReport()
    const key = previewKey(definitionOf(c))
    assert.equal(previewKey(definitionOf({ ...c, chart: "line" })), key)
    assert.equal(sameDefinition({ ...c, chart: "line" }, c), false)
    for (const other of [{ ...c, status: false }, { ...c, dated: false }, { ...c, thenBy: "doctor" as const }, { ...c, filters: { ...c.filters, clinic: "7" } }]) {
      assert.notEqual(previewKey(definitionOf(other)), key)
    }
  })

  it("reads its filter lists from the API", () => {
    assert.equal(isLiveScope("builder"), true)
  })
})
