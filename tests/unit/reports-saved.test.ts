import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { SHARE_GROUPS, groupOfRole, reportIdOf, shareInputs } from "../../src/modules/reports/saved-report-live.ts"
import { isLiveScope } from "../../src/modules/reports/operations-range.ts"

describe("saved report: the page's id", () => {
  it("takes a positive whole number only", () => {
    assert.equal(reportIdOf("12"), 12)
    assert.equal(reportIdOf(null), null)
    assert.equal(reportIdOf(""), null)
    assert.equal(reportIdOf("0"), null)
    assert.equal(reportIdOf("012"), null)
    assert.equal(reportIdOf("no-shows-by-clinic"), null)
    assert.equal(reportIdOf("1.5"), null)
    assert.equal(reportIdOf("-3"), null)
  })
})

describe("saved report: share groups", () => {
  it("maps the four fixed groups to the API roles and back", () => {
    assert.deepEqual(SHARE_GROUPS, { clinicManagers: "director", frontOffice: "reception", financeTeam: "finance", doctors: "doctor" })
    assert.equal(groupOfRole("doctor"), "doctors")
    assert.equal(groupOfRole("reception"), "frontOffice")
    assert.equal(groupOfRole("nurse"), undefined)
  })

  it("sends roles by name, people by id, never the owner and never a line twice", () => {
    const sent = shareInputs(
      [
        { kind: "role", group: "doctors", access: "view" },
        { kind: "person", id: "3", access: "edit" },
        { kind: "person", id: "9", access: "edit" },
        { kind: "role", group: "doctors", access: "edit" },
      ],
      3
    )
    assert.deepEqual(sent, [
      { kind: "role", target: "doctor", access: "view" },
      { kind: "person", target: "9", access: "edit" },
    ])
    assert.deepEqual(shareInputs([], null), [])
  })
})

describe("saved report: filters scope", () => {
  it("runs the Operations dashboard and saved reports on the API, the other dashboards not yet", () => {
    assert.equal(isLiveScope("operations"), true)
    assert.equal(isLiveScope("report:12"), true)
    assert.equal(isLiveScope("finance"), false)
    assert.equal(isLiveScope("clinical"), false)
  })
})
