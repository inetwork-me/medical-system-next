import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { dialNumber, whatsappNumber } from "../../src/modules/patients/profile/phone.ts"

describe("patient file phone links", () => {
  it("gives a local number the Saudi code for WhatsApp", () => {
    assert.equal(whatsappNumber("0593001287"), "966593001287")
    assert.equal(whatsappNumber("+966 59 300 1287"), "966593001287")
    assert.equal(whatsappNumber("00966593001287"), "966593001287")
  })
  it("keeps digits and a leading plus for the call link", () => {
    assert.equal(dialNumber("+966 (59) 300-1287"), "+966593001287")
    assert.equal(dialNumber("059 300 1287"), "0593001287")
  })
})
