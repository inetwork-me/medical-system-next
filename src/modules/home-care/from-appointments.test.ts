import assert from "node:assert/strict"
import { test } from "node:test"

import { NEEDS_BY_KIND, patientFromAppointment, shiftDate, statusOf, visitFromAppointment, type ApptAddressIn, type ApptHomeIn } from "./from-appointments"

const clocks = { apptToday: "2026-11-16", hcToday: "2026-11-23" }
const addr: ApptAddressIn = { patientId: "004812", district: { en: "Al Nakheel", ar: "النخيل" }, lat: 24.77, lng: 46.64 }
const visit = (o: Omit<Partial<ApptHomeIn>, "home"> & { home?: Partial<NonNullable<ApptHomeIn["home"]>> } = {}): ApptHomeIn => ({
  id: "new-2026-11-16-nh-600-004812",
  date: "2026-11-16",
  start: 600,
  duration: 15,
  patient: { en: "Sara Ahmed", ar: "سارة أحمد" },
  reason: { en: "Flu vaccine · adult", ar: "لقاح الإنفلونزا · بالغ" },
  status: "booked",
  ...o,
  home: { addressId: "adr-004812-home", kind: "vaccine", service: "flu-adult", phone: "050 123 4567", bookedOn: "2026-11-16", status: "booked", ...o.home },
})

test("a booked home visit becomes a waiting Home care request from Appointments", () => {
  const v = visitFromAppointment(visit(), addr, clocks)!
  assert.equal(v.source, "appointments")
  assert.equal(v.status, "waiting")
  assert.equal(v.id, "appt-new-2026-11-16-nh-600-004812")
  assert.equal(v.patientId, "appt-p-004812")
  assert.deepEqual(v.service, { en: "Flu vaccine · adult", ar: "لقاح الإنفلونزا · بالغ" })
  assert.deepEqual(v.area, addr.district)
})

test("the visit keeps its distance from each module's today", () => {
  assert.equal(shiftDate("2026-11-16", clocks.apptToday, clocks.hcToday), "2026-11-23")
  assert.equal(shiftDate("2026-11-18", clocks.apptToday, clocks.hcToday), "2026-11-25")
  assert.equal(visitFromAppointment(visit({ date: "2026-11-18" }), addr, clocks)!.date, "2026-11-25")
})

test("needs follow the kind: a vaccine needs a cold box and a nurse, physio nothing on board", () => {
  assert.deepEqual(visitFromAppointment(visit(), addr, clocks)!.needs, ["coldBox", "nurse"])
  assert.deepEqual(visitFromAppointment(visit({ home: { kind: "physio", service: "physio" } }), addr, clocks)!.needs, NEEDS_BY_KIND.physio)
})

test("window starts at the booked time and is at least 45 min wide", () => {
  assert.deepEqual(visitFromAppointment(visit(), addr, clocks)!.window, { from: 600, to: 645 })
  assert.deepEqual(visitFromAppointment(visit({ duration: 60 }), addr, clocks)!.window, { from: 600, to: 660 })
})

test("booked ahead counts as requested on an earlier day", () => {
  const v = visitFromAppointment(visit({ date: "2026-11-18", home: { bookedOn: "2026-11-12" } }), addr, clocks)!
  assert.equal(v.earlier, true)
  assert.equal(visitFromAppointment(visit(), addr, clocks)!.earlier, undefined)
})

test("tracking steps: completed → done, not home → cancelled, on the way / cancelled → not a request", () => {
  assert.equal(statusOf(visit({ home: { status: "completed" } })), "done")
  assert.equal(statusOf(visit({ home: { status: "notHome" } })), "cancelled")
  assert.equal(statusOf(visit({ home: { status: "onTheWay" } })), null)
  assert.equal(statusOf(visit({ status: "cancelled" })), null)
  assert.equal(statusOf({ ...visit(), home: undefined }), null)
  assert.equal(visitFromAppointment(visit({ home: { status: "onTheWay" } }), addr, clocks), null)
})

test("the patient comes from the booking and the record; a child gets the guardian", () => {
  const p = patientFromAppointment(visit(), addr, { mrn: "004812", ageYears: 34, sex: "f", birthDate: "1992-04-12" })
  assert.equal(p.id, "appt-p-004812")
  assert.equal(p.phone, "050 123 4567")
  assert.deepEqual(p.loc, { lat: 24.77, lng: 46.64 })
  assert.equal(p.guardian, undefined)
  const g = { name: { en: "Guardian", ar: "ولي الأمر" }, relation: { en: "father", ar: "الأب" }, phone: "059 300 1287" }
  const child = patientFromAppointment(visit(), addr, { mrn: "004891", ageYears: 15, sex: "m", birthDate: "2011-03-12", guardian: g })
  assert.deepEqual(child.guardian, g)
})
