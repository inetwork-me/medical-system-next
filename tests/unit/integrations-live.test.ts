import assert from "node:assert/strict"
import { test } from "node:test"

import { cardAction, cardFact } from "../../src/modules/settings/integrations-live-data.ts"

const NONE = { sms_sender: null, mada_terminals: null, lab_analyzers: null }
const IDS = ["nphies", "zatca", "seha", "yakeen", "nafath", "m365", "sms", "mada", "hl7"] as const

test("with nothing stored, only the Microsoft 365 card has a line of its own", () => {
  assert.deepEqual(IDS.filter((id) => cardFact(id, NONE) !== null), ["m365"])
})

test("stored facts show on their own card", () => {
  const facts = { sms_sender: "TestClinic", mada_terminals: 3, lab_analyzers: 2 }
  assert.deepEqual(cardFact("sms", facts), { kind: "sender", name: "TestClinic" })
  assert.deepEqual(cardFact("mada", facts), { kind: "terminals", n: 3 })
  assert.deepEqual(cardFact("hl7", facts), { kind: "analyzers", n: 2 })
  for (const id of ["nphies", "zatca", "seha", "yakeen", "nafath"] as const) assert.equal(cardFact(id, facts), null)
})

test("six cards have Test, ZATCA has Manage, mail and SMS have Open", () => {
  assert.equal(IDS.filter((id) => cardAction(id) === "test").length, 6)
  assert.equal(cardAction("zatca"), "manage")
  assert.deepEqual(IDS.filter((id) => cardAction(id) === "open"), ["m365", "sms"])
})
