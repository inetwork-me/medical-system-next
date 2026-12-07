import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { ApiError } from "../../src/lib/api/errors.ts"
import { bookFailure, pickExact } from "../../src/modules/appointments/new/booking-rules.ts"

const patient = (id: number, mrn: string) => ({ id, mrn, name_en: "A", name_ar: "أ", initials: "A", age: null, guardian: null, insurance: null, balance: null })

describe("bookFailure", () => {
  it("reads a taken time from the 409 slot_taken code", () => {
    assert.equal(bookFailure(new ApiError(409, "slot_taken")), "taken")
  })
  it("reads a refused start time (422 on start) as taken", () => {
    assert.equal(bookFailure(new ApiError(422, "validation", { fieldErrors: { start: ["This time is not available."] } })), "taken")
  })
  it("reads 403 as forbidden", () => {
    assert.equal(bookFailure(new ApiError(403, "forbidden")), "forbidden")
  })
  it("treats anything else as failed", () => {
    assert.equal(bookFailure(new ApiError(422, "validation", { fieldErrors: { patient_id: ["x"] } })), "failed")
    assert.equal(bookFailure(new Error("boom")), "failed")
  })
})

describe("pickExact (the prefilled patient)", () => {
  it("takes only the exact file number", () => {
    assert.equal(pickExact([patient(1, "004891"), patient(2, "004892")], "004892")?.id, 2)
  })
  it("never takes a single fuzzy hit", () => {
    assert.equal(pickExact([patient(1, "0048910")], "004891"), null)
    assert.equal(pickExact([], "004891"), null)
  })
})
