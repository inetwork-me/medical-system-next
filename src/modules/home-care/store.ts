"use client"

import * as React from "react"

import { isModuleEnabled } from "@/lib/modules"
import { HOME_VISITS, TODAY as APPT_TODAY, type Appointment } from "@/modules/appointments/data"
import { addressById } from "@/modules/appointments/home"
import { patientById, patientDetails } from "@/modules/patients/data"
import { emit, registerRoute, type LatLng } from "@/lib/integrations/gps"
import { AMBULANCES, HC_TODAY, PAST_VISITS, VISITS, setLinkedPatients } from "./data"
import { patientFromAppointment, visitFromAppointment, type ApptPatientIn } from "./from-appointments"
import { isToday, newToken, waitingCount } from "./rules"
import type { Ambulance, Clock, HcPatient, UnitState, Visit } from "./types"

/**
 * Home care session store: the design's day with this session's changes — assignments, queue orders, status changes,
 * new requests, every message sent to a patient (tracking links, arrival times, new times after a reorder or a delay) and
 * every opening of a tracking link. Kept in sessionStorage like the other module stores.
 */

export type SendKind = "link" | "assigned" | "reorder" | "delay" | "request" | "cancel"
export type SendLog = {
  visitId: string
  kind: SendKind
  channel: "sms" | "whatsapp" | "email"
  to: string
  app: boolean
  at: Clock
  /** WhatsApp didn't go through and the SMS went instead. */
  fellBack?: boolean
  /** The time the patient was told. */
  eta?: Clock
}
export type OpenLog = { token: string; at: string; ok: boolean }

type State = {
  visits: Record<string, Partial<Visit>>
  /** A unit's state after the crew moved a visit along (Leave → on the way, Arrived → at a patient, Done → available). */
  units: Record<string, UnitState>
  added: Visit[]
  queues: Record<string, string[]>
  sends: SendLog[]
  opens: OpenLog[]
  directions: { token: string; text: string; at: string }[]
  seq: number
}

const KEY = "ms.homeCare.session"
const EMPTY: State = { visits: {}, units: {}, added: [], queues: {}, sends: [], opens: [], directions: [], seq: 1 }
let state: State = EMPTY
let loaded = false
const listeners = new Set<() => void>()

function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) }
  } catch {}
}
function commit(next: State) {
  state = next
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const read = () => {
  load()
  return state
}
/** The server render (and hydration) snapshot: a distinct object, so linked requests (sessionStorage) only join after hydration. */
const SERVER: State = { ...EMPTY }
const serverState = () => SERVER
function useSlice<T>(select: (s: State) => T): T {
  return select(React.useSyncExternalStore(subscribe, read, serverState))
}

/* ------------------------------------------------------------------ requests from Appointments › Home visits */

const APPT_KEY = "ms.appointments.session"
type ApptSession = { changes?: Record<string, { status?: Appointment["status"]; moved?: boolean; home?: Partial<NonNullable<Appointment["home"]>> }>; booked?: Appointment[] }
let linkCache: { raw: string | null; on: boolean; today: Visit[]; past: Visit[]; patients: HcPatient[] } | null = null
/**
 * Home visits booked in Appointments (the seed plus this session's bookings and their tracking steps, read from the
 * Appointments session) as Home care requests with `source: "appointments"`. Only while Appointments is on for the branch;
 * with it off the other two sources (Nabdi app, call centre) still work. Nothing is booked twice: Appointments' `book()`
 * stays the one booking path, Home care only reads it.
 */
function linked(): { today: Visit[]; past: Visit[]; patients: HcPatient[] } {
  if (typeof window === "undefined") return { today: [], past: [], patients: [] }
  const on = isModuleEnabled("appointments")
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(APPT_KEY)
  } catch {}
  if (linkCache && linkCache.raw === raw && linkCache.on === on) return linkCache
  const out = { raw, on, today: [] as Visit[], past: [] as Visit[], patients: [] as HcPatient[] }
  if (on) {
    let saved: ApptSession = {}
    try {
      saved = raw ? (JSON.parse(raw) as ApptSession) : {}
    } catch {}
    const patients: HcPatient[] = []
    for (const a0 of [...HOME_VISITS, ...(saved.booked ?? []).filter((a) => a.home)]) {
      const c = saved.changes?.[a0.id]
      if (c?.moved) continue
      const a: Appointment = { ...a0, status: c?.status ?? a0.status, home: a0.home && c?.home ? { ...a0.home, ...c.home } : a0.home }
      const addr = a.home && addressById(a.home.addressId)
      if (!addr) continue
      const v = visitFromAppointment(a, addr, { apptToday: APPT_TODAY, hcToday: HC_TODAY })
      if (!v) continue
      const rec = patientById(addr.patientId)
      const info: ApptPatientIn | undefined = rec && {
        mrn: rec.mrn,
        ageYears: rec.age,
        sex: rec.gender === "female" ? "f" : "m",
        birthDate: patientDetails(rec).birthDate,
        guardian: rec.age < 18 && a.home ? { name: { en: "Guardian", ar: "ولي الأمر" }, relation: { en: "father", ar: "الأب" }, phone: a.home.phone } : undefined,
      }
      patients.push(patientFromAppointment(a, addr, info))
      if (v.date === HC_TODAY) out.today.push(v)
      else if (v.date < HC_TODAY && (v.status === "done" || v.status === "cancelled")) out.past.push(v)
      // Booked for a later day: it joins the requests on that day.
    }
    out.patients = patients
  }
  linkCache = out
  return out
}

// Patients of linked requests, read from the Appointments session when a screen asks for one (no writes while reading).
setLinkedPatients(() => linked().patients)

const NO_LINK = { today: [], past: [], patients: [] }
let vCache: { s: State; link: ReturnType<typeof linked>; list: Visit[] } | null = null
function visitsOf(s: State): Visit[] {
  const link = s === SERVER ? NO_LINK : linked()
  if (vCache?.s === s && vCache.link === link) return vCache.list
  // Today's work: requests made this session for today (one for a later day waits for that day), linked and seeded ones.
  const list = [...s.added.filter((v) => isToday(v, HC_TODAY)), ...link.today, ...VISITS].map((v) => (s.visits[v.id] ? { ...v, ...s.visits[v.id] } : v))
  vCache = { s, link, list }
  return list
}
let uCache: { s: State; list: Ambulance[] } | null = null
function unitsOf(s: State): Ambulance[] {
  if (uCache?.s === s) return uCache.list
  const list = AMBULANCES.map((u) => {
    const q = s.queues[u.id] ? { ...u, queue: s.queues[u.id] } : u
    // Once the crew moved a visit along, the unit's state is theirs (and a seeded stop no longer applies).
    return s.units?.[u.id] ? { ...q, state: s.units[u.id], stoppedSince: undefined } : q
  })
  uCache = { s, list }
  return list
}

/** Today's visits and requests (with this session's changes). */
export const useVisits = () => useSlice(visitsOf)
export const useUnits = () => useSlice(unitsOf)
export const useSends = () => useSlice((s) => s.sends)
/** The sends as stored right now (effects: the hook's first render is the server snapshot). */
export const readSends = () => read().sends
export const useOpens = () => useSlice((s) => s.opens)
/** Requests waiting to be assigned today (the nav badge). */
export const useWaitingCount = () => useSlice((s) => waitingCount(visitsOf(s), HC_TODAY))
/** Requests booked for a later day (Requests › "Booked for later"); they join the queue on their day. */
export const useLaterRequests = () => useSlice((s) => s.added.filter((v) => v.date > HC_TODAY))
/** History: past visits plus today's done and cancelled ones. */
export function usePastVisits() {
  const today = useVisits()
  return React.useMemo(() => [...today.filter((v) => v.status === "done" || v.status === "cancelled"), ...linked().past, ...PAST_VISITS], [today])
}

/* ------------------------------------------------------------------ actions */

const patch = (s: State, id: string, p: Partial<Visit>): State => ({ ...s, visits: { ...s.visits, [id]: { ...s.visits[id], ...p } } })

/** Put a waiting request on a unit at `index` of its queue (the dispatcher's choice). */
export function assignVisit(visitId: string, unitId: string, index: number, window: Visit["window"], etaAt: Clock, sent?: SendLog) {
  const s = read()
  const unit = unitsOf(s).find((u) => u.id === unitId)!
  const open = unit.queue.filter((id) => {
    const v = visitsOf(s).find((x) => x.id === id)
    return v && v.status !== "done" && v.status !== "cancelled"
  })
  const done = unit.queue.filter((id) => !open.includes(id))
  const q = [...open.filter((id) => id !== visitId)]
  q.splice(Math.min(index, q.length), 0, visitId)
  let next = patch(s, visitId, { status: "assigned", ambulanceId: unitId, window, etaAt })
  next = { ...next, queues: { ...next.queues, [unitId]: [...done, ...q] } }
  if (sent) next = { ...next, sends: [...next.sends, sent] }
  commit(next)
}

/** New order for a unit's queue, with the new ETAs and the messages sent to the patients whose time changed. */
export function reorderQueue(unitId: string, order: string[], etas: Record<string, Clock>, sent: SendLog[]) {
  let next = { ...read(), queues: { ...read().queues, [unitId]: order } }
  for (const [id, eta] of Object.entries(etas)) next = patch(next, id, { etaAt: eta })
  commit({ ...next, sends: [...next.sends, ...sent] })
}

export function logSend(e: SendLog | SendLog[]) {
  const s = read()
  commit({ ...s, sends: [...s.sends, ...(Array.isArray(e) ? e : [e])] })
}

/** A tracking link for the visit (the one it has, or a new long random token; the demo's short tokens keep working). */
export function tokenFor(visitId: string) {
  const s = read()
  const v = visitsOf(s).find((x) => x.id === visitId)
  if (v?.token) return v.token
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const token = newToken(bytes)
  commit({ ...patch(s, visitId, { token }), seq: s.seq + 1 })
  return token
}

/* ------------------------------------------------------------------ visit progress (the crew moves a visit along) */

/**
 * Leave: the unit sets off for the visit — on the way, with its ETA; the GPS feed follows it to the patient's door. The
 * caller sends the tracking link (automatically, by the patient's channel).
 */
export function leaveFor(visitId: string, unitId: string, at: Clock, etaAt: Clock, from: LatLng, to: LatLng) {
  const s = read()
  commit({ ...patch(s, visitId, { status: "onTheWay", ambulanceId: unitId, leftAt: at, etaAt }), units: { ...s.units, [unitId]: "onTheWay" } })
  registerRoute(unitId, [from, { lat: (from.lat + to.lat) / 2, lng: from.lng }, { lat: (from.lat + to.lat) / 2, lng: to.lng }, to], { speed: 30 })
  emit(unitId)
}
/** Arrived: the team is at the patient (the tracking page says "the team is with you"). */
export function arriveAt(visitId: string, unitId: string, at: Clock, where: LatLng) {
  const s = read()
  commit({ ...patch(s, visitId, { status: "atPatient", arrivedAt: at, startedAt: at }), units: { ...s.units, [unitId]: "atPatient" } })
  // Parked at the door: a stop here isn't "Delayed" (the unit isn't on the way any more).
  registerRoute(unitId, [where], { speed: 0 })
  emit(unitId)
}
/** Done: the visit ends — and with it the tracking link. The unit is free until it leaves for the next one. */
export function finishVisit(visitId: string, unitId: string, at: Clock) {
  const s = read()
  commit({ ...patch(s, visitId, { status: "done", doneAt: at }), units: { ...s.units, [unitId]: "available" } })
}

/**
 * Cancel a visit that hasn't started (waiting or assigned, v17.1): it leaves the unit's queue and today's work, keeps
 * its reason, and shows in History as cancelled. The caller tells the patient.
 */
export function cancelVisit(visitId: string, reason: Visit["cancelReason"], sent?: SendLog) {
  const s = read()
  let next = patch(s, visitId, { status: "cancelled", cancelReason: reason })
  if (sent) next = { ...next, sends: [...next.sends, sent] }
  commit(next)
}

/** New request (call centre / desk): waiting to assign. */
export function addRequest(v: Omit<Visit, "id" | "status">) {
  const s = read()
  const id = `v-new-${s.seq}`
  commit({ ...s, added: [{ ...v, id, status: "waiting" }, ...s.added], seq: s.seq + 1 })
  return id
}

/** Every opening of a tracking link is logged (also the wrong date-of-birth tries). */
export function logOpen(token: string, ok: boolean) {
  const s = read()
  commit({ ...s, opens: [...s.opens, { token, at: new Date().toISOString(), ok }] })
}
export function logDirections(token: string, text: string) {
  const s = read()
  commit({ ...s, directions: [...s.directions, { token, text, at: new Date().toISOString() }] })
}
