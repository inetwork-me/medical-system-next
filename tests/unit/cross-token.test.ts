import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readCrossToken } from "../../src/lib/cross-token.ts"

describe("readCrossToken", () => {
  it("reads the code from the fragment", () => {
    assert.equal(readCrossToken("#cross_token=abcdefghijklmnop1234"), "abcdefghijklmnop1234")
    assert.equal(readCrossToken("#cross_token=eyJpdiI6Ij%2BAbc%3D%3D"), "eyJpdiI6Ij+Abc==")
  })
  it("gives none for a missing, short or odd fragment", () => {
    assert.equal(readCrossToken(""), null)
    assert.equal(readCrossToken("#"), null)
    assert.equal(readCrossToken("#cross_token="), null)
    assert.equal(readCrossToken("#cross_token=short"), null)
    assert.equal(readCrossToken("#token=abcdefghijklmnop1234"), null)
    assert.equal(readCrossToken("#cross_token=abcdefghijklmnop1234&x=1"), null)
    assert.equal(readCrossToken("#cross_token=abcdefghijklmnop%ZZ12"), null)
  })
})
