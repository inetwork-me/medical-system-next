/**
 * Home care rules (v16.0 · brief Part B). Pure functions, unit-tested in rules.test.ts:
 * - suggesting a unit: carries every need → can arrive inside the window (live position + today's queue, inside its
 *   shift) → shortest drive → fewest visits left; units missing a need (or in maintenance) come back disabled with the reason;
 * - the ordered queue: ETAs after a reorder, and which waiting patients' times changed (only they are told);
 * - "Delayed": on the way and stopped for more than 3 min → the ETA moves by the minutes stopped;
 * - equipment: oxygen under 40 %, cold box out of 2–8 °C, maintenance (GPS off, no assigning);
 * - the tracking link stops when the visit ends.
 */
import { driveMinutes, kmBetween, type LatLng } from "@/lib/integrations/gps"
import type { Ambulance, Clock, NeedKey, ServiceKey, UnitStatus, Visit, VisitStatus } from "./types"

/** City traffic speed for home-care ETAs (km/h): slower than the GPS stub's open-road default. */
export const TRAFFIC_KMH = 24
/** Road distance ≈ 1.3 × the straight line. */
export const ROAD_FACTOR = 1.3
/** Stopped on the way for more than this many minutes → Delayed. */
export const DELAY_AFTER_MIN = 3
/** Oxygen under this % → "Swap the cylinder before the next visit". */
export const OXYGEN_MIN = 40
/** Cold boxes must stay between 2 and 8 °C. */
export const COLD_BOX = { min: 2, max: 8 } as const

/* ------------------------------------------------------------------ time */

/** "10:58" → 658. */
export const hm = (s: string): Clock => {
  const [h, m] = s.split(":").map(Number)
  return h * 60 + m
}
/** 658 → "10:58". */
export const clock = (c: Clock) => {
  const m = ((Math.round(c) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
}
/** "14:00–15:00". */
export const windowText = (w: { from: Clock; to: Clock }) => `${clock(w.from)}–${clock(w.to)}`

/* ------------------------------------------------------------------ distance */

/** Road km, one decimal. */
export const roadKm = (a: LatLng, b: LatLng) => Math.round(kmBetween(a, b) * ROAD_FACTOR * 10) / 10
/** Drive minutes at traffic speed (at least 1). */
export const driveMin = (a: LatLng, b: LatLng) => driveMinutes(a, b, TRAFFIC_KMH)

/* ------------------------------------------------------------------ services */

const COLD: ServiceKey[] = ["labColdBox", "vaccineColdBox"]

/** Does the unit carry this need? (A unit in maintenance carries nothing usable.) */
export function carries(u: Pick<Ambulance, "services" | "crew">, need: NeedKey): boolean {
  if (need === "glucoseMeter") return true
  if (need === "nurse") return u.crew.some((c) => c.role === "nurse")
  const usable = u.services.filter((s) => s.state !== "inService").map((s) => s.key)
  if (need === "coldBox") return COLD.some((k) => usable.includes(k))
  return usable.includes(need)
}
export const missingNeeds = (u: Pick<Ambulance, "services" | "crew">, needs: NeedKey[]) => needs.filter((n) => !carries(u, n))

/* ------------------------------------------------------------------ status */

/** On the way and standing still for more than 3 min. */
export function isDelayed(u: Pick<Ambulance, "state" | "stoppedSince">, now: Clock) {
  return u.state === "onTheWay" && u.stoppedSince !== undefined && now - u.stoppedSince > DELAY_AFTER_MIN
}
export const unitStatus = (u: Ambulance, now: Clock): UnitStatus => (isDelayed(u, now) ? "delayed" : u.state)
/** Maintenance turns GPS off and blocks assigning. */
export const canAssign = (u: Pick<Ambulance, "state">) => u.state !== "maintenance"
export const gpsOn = (u: Pick<Ambulance, "state">) => u.state !== "maintenance"

/**
 * The ETA after a stop: the old ETA moves by the minutes stopped, and never earlier than driving there from now.
 * (Stopped 4 min with an ETA of 11:10 → 11:14.)
 */
export function delayedEta(oldEta: Clock, stoppedMin: number, now: Clock, drive: number): Clock {
  return Math.max(oldEta + Math.max(0, stoppedMin), now + drive)
}

/* ------------------------------------------------------------------ queue */

const CLOSED: VisitStatus[] = ["done", "cancelled"]
export const isOpen = (v: Pick<Visit, "status">) => !CLOSED.includes(v.status)
/** The visit the unit is busy with now (on the way to, or at). */
export const isCurrent = (v: Pick<Visit, "status">) => v.status === "onTheWay" || v.status === "atPatient"

/** A stop for the scheduler. */
export type Stop = { id: string; loc: LatLng; window: { from: Clock; to: Clock }; duration: number; status: VisitStatus; etaAt?: Clock; startedAt?: Clock; arrivedAt?: Clock }
export type Planned = { id: string; eta: Clock; leave: Clock; drive: number; km: number; late: boolean; afterShift: boolean }

/**
 * Today's plan for a unit: walks its open stops in order from where it is now. The current stop keeps its known ETA
 * (on the way) or its arrival (at the patient); every later stop is the previous one's leave time + the drive, never
 * before its window opens. `late` = arrives after the window closes; `afterShift` = finishes after the shift ends.
 */
export function schedule(stops: Stop[], at: { now: Clock; pos: LatLng; shiftEnd: Clock }): Planned[] {
  let t = at.now
  let pos = at.pos
  const out: Planned[] = []
  for (const s of stops.filter(isOpen)) {
    let eta: Clock
    let drive = 0
    let km = 0
    if (s.status === "atPatient") {
      eta = s.arrivedAt ?? s.startedAt ?? t
      t = Math.max(at.now, (s.startedAt ?? eta) + s.duration)
    } else {
      drive = driveMin(pos, s.loc)
      km = roadKm(pos, s.loc)
      eta = s.status === "onTheWay" && s.etaAt !== undefined ? s.etaAt : Math.max(t + drive, s.window.from)
      t = eta + s.duration
    }
    out.push({ id: s.id, eta, leave: t, drive, km, late: eta > s.window.to, afterShift: t > at.shiftEnd })
    pos = s.loc
  }
  return out
}

/** Move one item (drag or keyboard reorder). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice()
  const [x] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(next.length, to)), 0, x)
  return next
}

/**
 * After a reorder: the new plan and the waiting patients whose arrival time actually changed (only they are told the new
 * time). The visit in progress and done visits are never in the list.
 */
export function reorderEtas(stops: Stop[], order: string[], at: { now: Clock; pos: LatLng; shiftEnd: Clock }) {
  const before = new Map(schedule(stops, at).map((p) => [p.id, p.eta]))
  const byId = new Map(stops.map((s) => [s.id, s]))
  const reordered = order.map((id) => byId.get(id)!).filter(Boolean)
  const plan = schedule(reordered, at)
  const changed = plan.filter((p) => {
    const s = byId.get(p.id)!
    return !isCurrent(s) && before.get(p.id) !== p.eta
  })
  return { plan, changed: changed.map((p) => ({ id: p.id, from: before.get(p.id)!, to: p.eta })) }
}

/** Where a new visit goes in a queue: before the first open, not-current stop whose window opens later. */
export function insertIndex(stops: Pick<Stop, "window" | "status">[], window: { from: Clock }) {
  const i = stops.findIndex((s) => isOpen(s) && !isCurrent(s) && s.window.from > window.from)
  return i < 0 ? stops.length : i
}

/* ------------------------------------------------------------------ suggesting a unit */

export type UnitCtx = { unit: Ambulance; stops: Stop[]; pos: LatLng; status: UnitStatus }
export type Suggestion = {
  unitId: string
  /** Why it can't take the visit: the first missing need, or maintenance. */
  disabled?: { reason: "maintenance" } | { reason: "missing"; need: NeedKey }
  /** It can arrive inside the window and finish inside its shift. */
  canArrive: boolean
  eta: Clock
  drive: number
  km: number
  /** Open visits left before this one is added. */
  left: number
  /** Index in the queue where the visit would go, and the stop it follows (none = first). */
  index: number
  after?: string
  free: boolean
}

/**
 * Units for a visit, best first: (1) it carries every need, (2) it can arrive inside the window, (3) shortest drive,
 * (4) fewest visits left. Disabled units (missing a need, or in maintenance) come last, with their reason. The
 * dispatcher always makes the final choice.
 */
export function suggestUnits(req: { needs: NeedKey[]; loc: LatLng; window: { from: Clock; to: Clock }; duration: number }, units: UnitCtx[], now: Clock): Suggestion[] {
  const rows = units.map((c): Suggestion => {
    const open = c.stops.filter(isOpen)
    const index = insertIndex(open, req.window)
    const probe: Stop = { id: "__new", loc: req.loc, window: req.window, duration: req.duration, status: "assigned" }
    const plan = schedule([...open.slice(0, index), probe, ...open.slice(index)], { now, pos: c.pos, shiftEnd: c.unit.shift.to })
    const p = plan.find((x) => x.id === "__new")!
    const after = index > 0 ? open[index - 1].id : undefined
    const base = { unitId: c.unit.id, eta: p.eta, drive: p.drive, km: p.km, left: open.length, index, after, free: open.length === 0 }
    const shiftOk = !plan.some((x) => x.afterShift) && p.eta >= c.unit.shift.from
    // Adding it must not make a visit that was on time late.
    const lateBefore = new Set(schedule(open, { now, pos: c.pos, shiftEnd: c.unit.shift.to }).filter((x) => x.late).map((x) => x.id))
    const pushesLate = plan.some((x) => x.id !== "__new" && x.late && !lateBefore.has(x.id))
    const canArrive = !p.late && shiftOk && !pushesLate
    if (!canAssign(c.unit)) return { ...base, canArrive: false, disabled: { reason: "maintenance" } }
    const miss = missingNeeds(c.unit, req.needs)
    if (miss.length) return { ...base, canArrive: false, disabled: { reason: "missing", need: miss[0] } }
    return { ...base, canArrive }
  })
  return rows.sort(
    (a, b) =>
      Number(!!a.disabled) - Number(!!b.disabled) ||
      Number(b.canArrive) - Number(a.canArrive) ||
      a.drive - b.drive ||
      a.left - b.left ||
      a.unitId.localeCompare(b.unitId)
  )
}

/** The suggested unit (first enabled one), if any. */
export const suggested = (list: Suggestion[]) => list.find((s) => !s.disabled)

/* ------------------------------------------------------------------ equipment alerts */

export type Alert =
  | { kind: "delayed"; unitId: string; stopped: number; eta: Clock; visitId?: string }
  | { kind: "oxygen"; unitId: string; level: number }
  | { kind: "coldBox"; unitId: string; temp: number; box: ServiceKey }
  | { kind: "gpsOff"; unitId: string; backAt?: Clock }

/** Live map › Alerts, most urgent first: delayed, low oxygen, cold box out of range, GPS off for maintenance. */
export function alertsOf(units: { unit: Ambulance; eta?: Clock; visitId?: string }[], now: Clock): Alert[] {
  const out: Alert[] = []
  for (const { unit: u, eta, visitId } of units)
    if (isDelayed(u, now)) out.push({ kind: "delayed", unitId: u.id, stopped: now - (u.stoppedSince ?? now), eta: eta ?? now, visitId })
  for (const { unit: u } of units) {
    const o = u.services.find((s) => s.key === "oxygen")
    if (u.state !== "maintenance" && o && o.state !== "inService" && o.level !== undefined && o.level < OXYGEN_MIN) out.push({ kind: "oxygen", unitId: u.id, level: o.level })
  }
  for (const { unit: u } of units)
    for (const s of u.services)
      if (COLD.includes(s.key) && s.temp !== undefined && (s.temp < COLD_BOX.min || s.temp > COLD_BOX.max)) out.push({ kind: "coldBox", unitId: u.id, temp: s.temp, box: s.key })
  for (const { unit: u } of units) if (!gpsOn(u)) out.push({ kind: "gpsOff", unitId: u.id, backAt: u.maintenance?.backAt })
  return out
}

/* ------------------------------------------------------------------ tracking link */

/** The tracking link works from the moment it's sent until the visit ends (done or cancelled); no fixed number of days. */
export function linkState(v: Pick<Visit, "status"> | undefined): "active" | "ended" | "invalid" {
  if (!v) return "invalid"
  return isOpen(v) ? "active" : "ended"
}
/**
 * What the open tracking page shows: "planned" before the ambulance leaves (a link can be sent for an assigned visit) —
 * the time, no live map yet; "onTheWay" with the live map and ETA; "withYou" only once the team is at the patient.
 */
export function trackingView(v: Pick<Visit, "status">): "planned" | "onTheWay" | "withYou" {
  if (v.status === "onTheWay") return "onTheWay"
  if (v.status === "atPatient") return "withYou"
  return "planned"
}

/** The date of birth typed on the tracking page matches the record (ISO day). */
export const dobMatches = (typed: string, birthDate: string) => typed.slice(0, 10) === birthDate.slice(0, 10)
/** Wrong date-of-birth tries before the link locks (then the patient calls the hospital). */
export const MAX_DOB_TRIES = 5
export const dobLocked = (wrongTries: number) => wrongTries >= MAX_DOB_TRIES

/** Characters of a tracking token: no 0/O or 1/I, so a token read out on the phone can't be misheard. */
const TOKEN_ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
export const TOKEN_LENGTH = 16
/** A new tracking token: 16 random characters (~80 bits), from the given random bytes (crypto in the app, fixed in tests). */
export function newToken(bytes: ArrayLike<number>): string {
  let out = ""
  for (let i = 0; i < TOKEN_LENGTH; i++) out += TOKEN_ABC[(bytes[i] ?? 0) % TOKEN_ABC.length]
  return out
}

/**
 * The tracking message: the hospital, the time, the link and the hospital phone only — never the patient's name (the
 * link can be forwarded), the diagnosis or the service.
 */
export function trackingText(o: { hospital: string; eta: Clock; link: string; phone: string; ar: boolean }) {
  return o.ar
    ? `${o.hospital}: فريق الرعاية المنزلية بالطريق لك، يوصل تقريباً ${clock(o.eta)}. تابع السيارة مباشرة: ${o.link} (يفتح بتاريخ ميلاد المريض). تبي تكلمنا؟ ${o.phone}`
    : `${o.hospital}: Your home care team is on the way, arriving about ${clock(o.eta)}. Follow the ambulance live: ${o.link} (opens with the patient's date of birth). Need us? ${o.phone}`
}
/** The visit was cancelled (v17.1): no name, service or reason in it, the hospital phone to book again. */
export function cancelText(o: { hospital: string; phone: string; ar: boolean }) {
  return o.ar
    ? `${o.hospital}: انلغت زيارة الرعاية المنزلية اليوم. تبي تحجز من جديد؟ كلمنا ${o.phone}`
    : `${o.hospital}: Your home care visit today is cancelled. To book again, call us on ${o.phone}`
}
/** The arrival-time message (a new request, assigning, a reorder, a delay): the time and the hospital phone only. */
export function timeText(o: { hospital: string; eta: Clock; phone: string; ar: boolean; changed?: boolean; window?: { from: Clock; to: Clock } }) {
  if (o.window)
    return o.ar
      ? `${o.hospital}: سجّلنا طلب الزيارة المنزلية، ويوصلك الفريق بين ${windowText(o.window)}. نرسل لك رابط التتبع لما تطلع السيارة. ${o.phone}`
      : `${o.hospital}: We've booked your home care visit. The team will come between ${windowText(o.window)}. We'll send a tracking link when the ambulance leaves. ${o.phone}`
  if (o.ar)
    return o.changed
      ? `${o.hospital}: تغيّر وقت وصول فريق الرعاية المنزلية، الوقت الجديد تقريباً ${clock(o.eta)}. تبي تكلمنا؟ ${o.phone}`
      : `${o.hospital}: فريق الرعاية المنزلية بيوصل لك تقريباً ${clock(o.eta)}. نرسل لك رابط التتبع لما تطلع السيارة. ${o.phone}`
  return o.changed
    ? `${o.hospital}: The home care team's arrival has changed. New time: about ${clock(o.eta)}. Need us? ${o.phone}`
    : `${o.hospital}: Your home care team will arrive at about ${clock(o.eta)}. We'll send a tracking link when the ambulance leaves. ${o.phone}`
}

/**
 * After a WhatsApp send: delivered → nothing more; any failure → the same text by SMS when the patient (or guardian) has a
 * mobile number; else the dispatcher is told it didn't go through.
 */
export function whatsappFallback(res: { state: "delivered" | "failed" }, mobile: string | undefined): { sms?: string; failed: boolean } {
  if (res.state === "delivered") return { failed: false }
  return mobile ? { sms: mobile, failed: false } : { failed: true }
}

/* ------------------------------------------------------------------ live */

/**
 * Stopped since (from the GPS feed): the first fix at speed 0 while on the way, kept while it stays at 0; moving again
 * clears it. (A unit with a stop already recorded keeps that one.)
 */
export const trackStop = (prev: Clock | undefined, speed: number, now: Clock): Clock | undefined => (speed === 0 ? (prev ?? now) : undefined)

/** Requests waiting to be assigned today (the nav badge and Live map's "Waiting to assign"). */
export const waitingCount = (visits: Pick<Visit, "status" | "date">[], today: string) => visits.filter((v) => v.status === "waiting" && v.date === today).length

/** Which requests are today's queue work: today's own; a request booked for a later day waits for that day. */
export const isToday = (v: Pick<Visit, "date">, today: string) => v.date === today
