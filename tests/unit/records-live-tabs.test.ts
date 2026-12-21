import assert from "node:assert/strict"
import { test } from "node:test"

import { recordsTabsFor } from "../../src/modules/records/live-tabs-rules.ts"
import { tabsOfRole } from "../../src/modules/records/tabs-by-role.ts"

const ALL = ["overview", "visits", "notes", "documents", "requests", "completion", "access"]
const FULL = ["records.overview.view", "records.visit.view", "records.view", "records.create", "records.edit", "records.approve", "records.export"]

test("a user with no records permission has no tab", () => {
  assert.deepEqual(recordsTabsFor([], ["doctor"]), [])
  assert.deepEqual(recordsTabsFor(["patients.view"], ["admin"]), [])
})

test("overview and visits follow their own named permissions, whatever the role", () => {
  assert.deepEqual(recordsTabsFor(["records.overview.view"], []), ["overview"])
  assert.deepEqual(recordsTabsFor(["records.visit.view"], ["somebody"]), ["visits"])
})

test("a doctor sees no Requests and no Access log, even holding every records grant", () => {
  const tabs = recordsTabsFor([...FULL, "records.note.view", "records.completion.view", "records.document.view", "records.prescription.view"], ["doctor"])
  assert.deepEqual(tabs, ["overview", "visits", "notes", "documents", "completion"])
  assert.ok(!tabs.includes("requests") && !tabs.includes("access"))
})

test("the records officer sees Requests, and no Visit notes or Access log", () => {
  const held = ["records.overview.view", "records.visit.view", "records.request.view", "records.completion.view", "records.document.view", "records.view", "records.edit", "records.approve"]
  assert.deepEqual(recordsTabsFor(held, ["records"]), ["overview", "visits", "documents", "requests", "completion"])
})

test("admin and director see every tab", () => {
  const held = [...FULL, "records.note.view", "records.request.view", "records.access.view", "records.completion.view", "records.document.view", "records.prescription.view"]
  assert.deepEqual(recordsTabsFor(held, ["admin"]), ALL)
  assert.deepEqual(recordsTabsFor(held, ["director"]), ALL)
})

test("Requests follows records.request.view, not the records edit grant", () => {
  assert.deepEqual(recordsTabsFor(["records.request.view"], []), ["requests"])
  assert.deepEqual(recordsTabsFor(["records.request.view"], ["admin"]), ["requests"])
  assert.ok(!recordsTabsFor(["records.edit", "records.view"], ["records"]).includes("requests"))
})

test("Visit notes follows records.note.view, not the records create grant", () => {
  assert.deepEqual(recordsTabsFor(["records.note.view"], []), ["notes"])
  assert.deepEqual(recordsTabsFor(["records.note.view"], ["nurse"]), ["notes"])
  assert.ok(!recordsTabsFor(["records.create", "records.view"], ["doctor"]).includes("notes"))
})

test("a nurse reads the Visit notes tab with the nurse grants", () => {
  const held = ["records.overview.view", "records.visit.view", "records.note.view", "records.view.own"]
  assert.deepEqual(recordsTabsFor(held, ["nurse"]), ["overview", "visits", "notes"])
})

test("the Access log follows records.access.view, not the records export grant", () => {
  assert.deepEqual(recordsTabsFor(["records.access.view"], ["privacy"]), ["access"])
  assert.deepEqual(recordsTabsFor(["records.access.view"], []), ["access"])
  assert.deepEqual(recordsTabsFor(["records.view", "records.export"], ["privacy"]), [])
})

test("a doctor holding the access view grant by mistake still sees the tab: the API permission decides", () => {
  assert.deepEqual(recordsTabsFor(["records.access.view"], ["doctor"]), ["access"])
})

test("a role the design does not know gets none of the unbuilt tabs", () => {
  assert.deepEqual(recordsTabsFor(FULL, ["claims"]), ["overview", "visits"])
  assert.deepEqual(recordsTabsFor(FULL, []), ["overview", "visits"])
})

test("no role is shown an unbuilt tab the design hides from it", () => {
  const unbuilt = ["completion", "access"]
  const roles = { doctor: "doctor", nurse: "nurse", records: "records", privacy: "privacy", reception: "reception", admin: "lead", director: "lead" } as const
  for (const [name, design] of Object.entries(roles)) {
    for (const tab of recordsTabsFor(FULL, [name]).filter((t) => unbuilt.includes(t))) assert.ok(tabsOfRole(design).includes(tab), `${name} ${tab}`)
  }
})

test("Chart completion follows records.completion.view, not the records create or edit grant", () => {
  assert.deepEqual(recordsTabsFor(["records.completion.view"], []), ["completion"])
  assert.deepEqual(recordsTabsFor(["records.completion.view"], ["records"]), ["completion"])
  assert.ok(!recordsTabsFor(["records.create", "records.edit", "records.view"], ["doctor"]).includes("completion"))
})

test("Documents follows the document and prescription grants, not the records create or edit grant", () => {
  assert.deepEqual(recordsTabsFor(["records.document.view", "records.note.view"], []), ["notes", "documents"])
  assert.deepEqual(recordsTabsFor(["records.document.view", "records.request.view"], ["records"]), ["documents", "requests"])
  assert.deepEqual(recordsTabsFor(["records.prescription.view"], ["pharmacy"]), ["documents"])
  assert.ok(!recordsTabsFor(["records.document.view"], ["records"]).includes("documents"))
  assert.ok(!recordsTabsFor(["records.create", "records.edit", "records.view"], ["doctor"]).includes("documents"))
})
