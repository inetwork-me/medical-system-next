import assert from "node:assert/strict"
import { test } from "node:test"

import { recordsTabsFor } from "../../src/modules/records/live-tabs-rules.ts"

test("a user with no records permission has no tab", () => {
  assert.deepEqual(recordsTabsFor([]), [])
  assert.deepEqual(recordsTabsFor(["patients.view", "settings.roles.view"]), [])
})

test("overview and visits follow their own named permissions", () => {
  assert.deepEqual(recordsTabsFor(["records.overview.view"]), ["overview"])
  assert.deepEqual(recordsTabsFor(["records.visit.view"]), ["visits"])
  assert.deepEqual(recordsTabsFor(["records.view", "records.view.own"]), [])
})

test("the records officer (view, edit, approve) sees overview, visits, documents, requests and chart completion", () => {
  const held = ["records.overview.view", "records.visit.view", "records.view", "records.edit", "records.approve"]
  assert.deepEqual(recordsTabsFor(held), ["overview", "visits", "documents", "requests", "completion"])
})

test("a nurse with own-branch grants opens visit notes, documents and chart completion", () => {
  const held = ["records.overview.view", "records.visit.view", "records.view.own", "records.create.own", "records.edit.own"]
  assert.deepEqual(recordsTabsFor(held), ["overview", "visits", "notes", "documents", "requests", "completion"])
})

test("the access log follows the export grant", () => {
  assert.deepEqual(recordsTabsFor(["records.export"]), ["access"])
  assert.deepEqual(recordsTabsFor(["records.export.own"]), ["access"])
})

test("reception sees visits and overview only", () => {
  assert.deepEqual(recordsTabsFor(["records.overview.view", "records.visit.view", "records.view.own"]), ["overview", "visits"])
})
