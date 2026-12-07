import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { withNotConnected } from "../../src/modules/appointments/calendar/notes.ts"

describe("not-connected note on toasts", () => {
  it("adds the label when the toast says a message was sent", () => {
    assert.equal(withNotConnected("Ali · 10:00. SMS sent.", true, "Third-party service, not connected yet"), "Ali · 10:00. SMS sent. · Third-party service, not connected yet")
  })
  it("leaves the text alone when nothing was said to be sent", () => {
    assert.equal(withNotConnected("Ali · 10:00.", false, "x"), "Ali · 10:00.")
  })
})
