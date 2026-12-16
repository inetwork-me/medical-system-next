import assert from "node:assert/strict"
import { test } from "node:test"
import { current, driveMinutes, eta, kmBetween, registerRoute, tick } from "./gps"

const OLAYA = { lat: 24.708, lng: 46.675 }
const YASMIN = { lat: 24.826, lng: 46.64 }

test("kmBetween is the straight-line distance", () => {
  const km = kmBetween(OLAYA, YASMIN)
  assert.ok(km > 12 && km < 14, `got ${km}`)
  assert.equal(kmBetween(OLAYA, OLAYA), 0)
})

test("eta adds the drive time at city speed, minute precision", () => {
  const at = "2026-11-25T10:30:00.000Z"
  const mins = driveMinutes(OLAYA, YASMIN)
  assert.equal(eta(OLAYA, YASMIN, at), new Date(Date.parse(at) + mins * 60_000).toISOString())
  assert.equal(driveMinutes(OLAYA, OLAYA), 1)
})

test("the mock feed moves along the registered route and reports GPS off", () => {
  registerRoute("AMB-T1", [OLAYA, YASMIN])
  assert.deepEqual({ lat: current("AMB-T1")!.lat, lng: current("AMB-T1")!.lng }, OLAYA)
  tick()
  assert.equal(current("AMB-T1")!.lat, YASMIN.lat)
  registerRoute("AMB-T2", [OLAYA], { off: true })
  assert.equal(current("AMB-T2"), null)
})
