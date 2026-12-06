import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { neutralise } from "../../src/lib/export/files.ts"

describe("export cell neutralising", () => {
  it("prefixes a quote on cells a spreadsheet would run as a formula", () => {
    for (const c of ["=SUM(A1)", "+1+1", "-2+3", "@cmd", "\tx", "\rx", "+966501234567"]) {
      assert.equal(neutralise(c), `'${c}`)
    }
  })

  it("leaves normal text, Arabic names and plain numbers alone", () => {
    for (const c of ["Ali Hassan", "علي حسن", "0501234567", "-5", "-12.5", "", "a=b"]) {
      assert.equal(neutralise(c), c)
    }
  })
})
