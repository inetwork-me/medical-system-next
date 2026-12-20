import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { requestActions } from "../../src/modules/records/request-actions.ts"

describe("requestActions", () => {
  it("always offers Open, also on a ready request the user logged", () => {
    for (const status of ["new", "consent", "preparing", "ready", "released"]) {
      assert.equal(requestActions(status, true).open, true)
      assert.equal(requestActions(status, false).open, true)
    }
  })
  it("offers Release only on a ready request to who may release", () => {
    assert.equal(requestActions("ready", true).release, true)
    assert.equal(requestActions("ready", false).release, false)
    assert.equal(requestActions("preparing", true).release, false)
  })
})
