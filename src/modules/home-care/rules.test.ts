import assert from "node:assert/strict"
import { test } from "node:test"

import { AMBULANCES, HC_NOW, VISITS, ambulanceOf, at } from "./data"
import { etaNow, queueOf, stopOf, suggestFor, unitPos } from "./plan"
import {
  alertsOf,
  carries,
  clock,
  delayedEta,
  dobMatches,
  hm,
  insertIndex,
  isDelayed,
  linkState,
  missingNeeds,
  moveItem,
  reorderEtas,
  schedule,
  suggestUnits,
  trackingText,
  trackingView,
  timeText,
  newToken,
  dobLocked,
  MAX_DOB_TRIES,
  waitingCount,
  whatsappFallback,
  trackStop,
  isToday,
  type Stop,
} from "./rules"
import type { Ambulance } from "./types"
import { clinicalContent } from "@/modules/messages/services/patient-gateway"

const visit = (id: string) => VISITS.find((v) => v.id === id)!
const unit = (id: string) => ambulanceOf(id)!
const pos = (u: Ambulance) => unitPos(u, VISITS)
const suggest = (id: string) => suggestFor(visit(id), AMBULANCES, VISITS, HC_NOW, pos)

test("clock helpers", () => {
  assert.equal(hm("10:58"), 658)
  assert.equal(clock(658), "10:58")
  assert.equal(clock(hm("07:05")), "07:05")
})

/* ------------------------------------------------------------------ suggesting a unit */

test("a unit must carry every need: cold box = lab or vaccines box, nurse = in the crew, maintenance carries nothing usable", () => {
  assert.ok(carries(unit("AMB-02"), "coldBox"), "lab cold box counts as a cold box")
  assert.ok(!carries(unit("AMB-01"), "coldBox"))
  assert.ok(carries(unit("AMB-04"), "nurse"))
  assert.ok(!carries(unit("AMB-05"), "nurse"), "no crew in the workshop")
  assert.ok(!carries(unit("AMB-05"), "oxygen"), "oxygen in service")
  assert.ok(carries(unit("AMB-03"), "glucoseMeter"), "standard kit on every unit")
  assert.deepEqual(missingNeeds(unit("AMB-03"), ["woundKit", "oxygen"]), ["woundKit"])
})

test("Reem (vaccination, Al Yasmin 14:00–15:00): AMB-02 best (shortest drive), then AMB-04, AMB-03; AMB-01 and AMB-05 disabled with the reason", () => {
  const list = suggest("v-reem")
  assert.deepEqual(
    list.map((s) => s.unitId),
    ["AMB-02", "AMB-04", "AMB-03", "AMB-01", "AMB-05"]
  )
  assert.equal(list[0].canArrive, true)
  assert.equal(list[0].after, "v-maha", "goes after Maha (by window)")
  assert.ok(list[0].drive < list[1].drive && list[1].drive < list[2].drive)
  assert.deepEqual(list[3].disabled, { reason: "missing", need: "coldBox" })
  assert.deepEqual(list[4].disabled, { reason: "maintenance" })
})

test("Hessa (insulin, 15:00–16:00): AMB-04 first — AMB-02 is closer but can't finish inside its 15:30 shift", () => {
  const list = suggest("v-hessa")
  assert.equal(list[0].unitId, "AMB-04")
  const amb02 = list.find((s) => s.unitId === "AMB-02")!
  assert.equal(amb02.canArrive, false)
  assert.ok(amb02.drive < list[0].drive, "closer, still ranked after: arriving in the window comes before the drive")
})

test("Yousef (wound dressing): AMB-04 suggested; AMB-03 has no wound care kit", () => {
  const list = suggest("v-yousef")
  assert.equal(list[0].unitId, "AMB-04")
  assert.deepEqual(list.find((s) => s.unitId === "AMB-03")!.disabled, { reason: "missing", need: "woundKit" })
})

test("tie-breaks: same drive → fewest visits left", () => {
  const base = { id: "X", plate: "", base: "olaya", state: "available" as const, crew: unit("AMB-04").crew, services: unit("AMB-04").services, shift: { from: 0, to: 1440 }, queue: [], home: at(100, 100) }
  const busy: Stop = { id: "b1", loc: at(100, 100), window: { from: hm("08:00"), to: hm("09:00") }, duration: 10, status: "assigned" }
  const list = suggestUnits(
    { needs: ["nurse"], loc: at(200, 100), window: { from: hm("14:00"), to: hm("15:00") }, duration: 20 },
    [
      { unit: { ...base, id: "BUSY" }, stops: [busy], pos: at(100, 100), status: "available" },
      { unit: { ...base, id: "FREE" }, stops: [], pos: at(100, 100), status: "available" },
    ],
    hm("10:00")
  )
  assert.deepEqual(
    list.map((s) => s.unitId),
    ["FREE", "BUSY"]
  )
})

test("a new visit goes before the first queued stop whose window opens later", () => {
  const stops = [{ status: "onTheWay" as const, window: { from: 600, to: 660 } }, { status: "assigned" as const, window: { from: 700, to: 760 } }, { status: "assigned" as const, window: { from: 800, to: 860 } }]
  assert.equal(insertIndex(stops, { from: 750 }), 2)
  assert.equal(insertIndex(stops, { from: 650 }), 1)
  assert.equal(insertIndex(stops, { from: 900 }), 3)
})

/* ------------------------------------------------------------------ ordered queue */

test("AMB-02 today: Sara 10:58 · Khalid 11:45 · Maha 13:30", () => {
  const u = unit("AMB-02")
  const plan = schedule(queueOf(u, VISITS).map(stopOf), { now: HC_NOW, pos: pos(u), shiftEnd: u.shift.to })
  assert.deepEqual(
    plan.map((p) => [p.id, clock(p.eta)]),
    [
      ["v-sara", "10:58"],
      ["v-khalid", "11:45"],
      ["v-maha", "13:30"],
    ]
  )
  assert.ok(plan.every((p) => !p.late))
})

test("reorder Khalid after Maha: ETAs recomputed, only Khalid is told (Maha's time didn't change), Sara (current) never", () => {
  const u = unit("AMB-02")
  const stops = queueOf(u, VISITS).map(stopOf)
  const res = reorderEtas(stops, ["v-noura", "v-sara", "v-maha", "v-khalid"], { now: HC_NOW, pos: pos(u), shiftEnd: u.shift.to })
  assert.deepEqual(
    res.changed.map((c) => c.id),
    ["v-khalid"]
  )
  const khalid = res.plan.find((p) => p.id === "v-khalid")!
  assert.ok(khalid.eta > hm("13:30"), "after Maha now")
  assert.ok(khalid.late, "after his 12:30 window")
  assert.equal(res.plan.find((p) => p.id === "v-maha")!.eta, hm("13:30"))
})

test("a reorder that changes nothing tells nobody", () => {
  const u = unit("AMB-02")
  const res = reorderEtas(queueOf(u, VISITS).map(stopOf), u.queue, { now: HC_NOW, pos: pos(u), shiftEnd: u.shift.to })
  assert.equal(res.changed.length, 0)
})

test("moveItem moves one item", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"])
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"])
})

/* ------------------------------------------------------------------ delayed */

test("Delayed = on the way and stopped more than 3 min", () => {
  const u = unit("AMB-03")
  assert.equal(isDelayed(u, hm("10:51")), false, "3 min is not yet delayed")
  assert.equal(isDelayed(u, hm("10:52")), true)
  assert.equal(isDelayed({ ...u, state: "atPatient" }, hm("11:30")), false, "standing at a patient isn't a delay")
  assert.equal(isDelayed(unit("AMB-02"), HC_NOW), false, "moving")
})

test("delayed ETA: the old ETA moves by the minutes stopped (11:10 + 4 → 11:14), never before driving there", () => {
  assert.equal(delayedEta(hm("11:10"), 4, hm("10:52"), 6), hm("11:14"))
  assert.equal(delayedEta(hm("11:00"), 4, hm("10:58"), 12), hm("11:10"))
  const u = unit("AMB-03")
  assert.equal(clock(etaNow(u, visit("v-abdullah"), HC_NOW, pos(u))!), "11:14")
})

test("alerts: delayed AMB-03, oxygen 32% on AMB-01, GPS off on AMB-05; cold box out of range is flagged", () => {
  const rows = AMBULANCES.map((u) => ({ unit: u, eta: undefined as number | undefined, visitId: undefined as string | undefined }))
  const list = alertsOf(rows, HC_NOW)
  assert.deepEqual(
    list.map((a) => `${a.kind}:${a.unitId}`),
    ["delayed:AMB-03", "oxygen:AMB-01", "gpsOff:AMB-05"]
  )
  const warm = { ...unit("AMB-02"), services: [{ key: "labColdBox" as const, temp: 11 }] }
  assert.deepEqual(
    alertsOf([{ unit: warm }], HC_NOW).map((a) => a.kind),
    ["coldBox"]
  )
})

/* ------------------------------------------------------------------ tracking link */

test("the tracking link works until the visit ends (no fixed days)", () => {
  assert.equal(linkState(visit("v-sara")), "active")
  assert.equal(linkState(visit("v-khalid")), "active")
  assert.equal(linkState(visit("v-noura")), "ended", "done")
  assert.equal(linkState({ status: "cancelled" }), "ended")
  assert.equal(linkState(undefined), "invalid")
})

test("the date of birth opens the page", () => {
  assert.ok(dobMatches("1992-04-12", "1992-04-12"))
  assert.ok(!dobMatches("1992-04-13", "1992-04-12"))
})

test("messages carry time, link and phone only — never the service or diagnosis", () => {
  for (const ar of [false, true]) {
    const a = trackingText({ hospital: "Al Noor Hospital", eta: hm("10:58"), link: "alnoor.care/t/8KQ2", phone: "920 001 234", ar })
    const b = timeText({ hospital: "Al Noor Hospital", eta: hm("11:45"), phone: "920 001 234", ar, changed: true })
    const c = timeText({ hospital: "Al Noor Hospital", eta: 0, phone: "920 001 234", ar, window: { from: hm("14:00"), to: hm("15:00") } })
    for (const s of [a, b, c]) {
      assert.ok(!/wound|dressing|جرح|ضماد/i.test(s), s)
      // No name either: the link can be forwarded.
      assert.ok(!/Sara|سارة/.test(s), s)
      assert.ok(!clinicalContent(s))
    }
    assert.ok(a.includes("10:58") && a.includes("alnoor.care/t/8KQ2") && a.includes("920 001 234"))
  }
})

/* ------------------------------------------------------------------ v16 review fixes */

test("an assigned visit's tracking page is planned, not 'the team is with you'", () => {
  assert.equal(trackingView({ status: "assigned" }), "planned")
  assert.equal(trackingView({ status: "waiting" }), "planned")
  assert.equal(trackingView({ status: "onTheWay" }), "onTheWay")
  assert.equal(trackingView({ status: "atPatient" }), "withYou")
})

test("a request booked for a later day stays out of today's queue and the waiting count", () => {
  const today = "2026-11-23"
  const list = [
    { status: "waiting" as const, date: today },
    { status: "waiting" as const, date: today },
    { status: "assigned" as const, date: today },
    { status: "waiting" as const, date: "2026-11-24" },
  ]
  assert.equal(waitingCount(list, today), 2)
  assert.deepEqual(
    list.map((v) => isToday(v, today)),
    [true, true, true, false]
  )
})

test("the nav badge counts today's waiting requests from the visits", () => {
  const today = VISITS[0].date
  assert.equal(waitingCount(VISITS, today), 3)
})

test("any WhatsApp failure goes by SMS when there's a mobile", () => {
  assert.deepEqual(whatsappFallback({ state: "delivered" }, "+966 55 218 4410"), { failed: false })
  assert.deepEqual(whatsappFallback({ state: "failed" }, "+966 55 218 4410"), { sms: "+966 55 218 4410", failed: false })
  assert.deepEqual(whatsappFallback({ state: "failed" }, undefined), { failed: true })
})

test("tracking tokens are long and random; the link locks after 5 wrong dates of birth", () => {
  const a = newToken(Array.from({ length: 16 }, (_, i) => i * 7))
  const b = newToken(Array.from({ length: 16 }, (_, i) => i * 11))
  assert.equal(a.length, 16)
  assert.notEqual(a, b)
  assert.ok(/^[A-HJ-NP-Z2-9]+$/.test(a))
  assert.ok(!dobLocked(MAX_DOB_TRIES - 1))
  assert.ok(dobLocked(MAX_DOB_TRIES))
})

test("stopped since comes from consecutive zero-speed fixes; moving clears it", () => {
  let since = trackStop(undefined, 0, 600)
  assert.equal(since, 600)
  since = trackStop(since, 0, 601)
  assert.equal(since, 600)
  assert.equal(trackStop(since, 30, 602), undefined)
})

test("the ETA on the way is worked out again from the live position", () => {
  const u = unit("AMB-02")
  const v = visit("v-sara")
  const stored = etaNow(u, v, HC_NOW, pos(u))
  const fromRouteStart = etaNow(u, v, HC_NOW, u.route![0], true)
  assert.equal(clock(stored!), "10:58")
  assert.equal(clock(fromRouteStart!), "10:58")
  // Halfway there a minute later, it's closer than the stored 10:58 would say.
  const mid = u.route![Math.floor(u.route!.length / 2)]
  assert.ok(etaNow(u, v, HC_NOW + 1, mid, true)! <= hm("10:58"))
})
