"use client"

import * as React from "react"

import {
  addClinicClosure,
  ApiError,
  getClinicSchedule,
  saveClinicBookingRules,
  saveClinicHours,
  type ApiBookingRulesChange,
  type ApiClosure,
  type ApiSchedule,
  type ApiScheduleDay,
} from "@/lib/api"
import { CLINICS_TODAY, WEEKDAYS, type BookingRules, type Clinic, type Closure, type Weekday } from "../data"
import { useCanEditClinics } from "../rooms-source"
import { updateClinic } from "../store"
import { shiftRange } from "../booking"

/**
 * The schedule of one clinic (CLN-05). On the real session (the clinic has a `live` part) one GET fills the opening hours, the
 * booking rules and the closures; every change is one small request, shown at once and put back to its saved value when the
 * request fails. In the sample build the hook reads and writes the Clinics store as before and nothing is requested.
 */
export type ScheduleState = "loading" | "error" | "ready"
export type AddClosureResult = "ok" | "exists" | "failed"

export type ScheduleSource = {
  live: boolean
  state: ScheduleState
  reload: () => void
  /** May change hours, rules and closures (`clinics.edit` or `clinics.edit.own`); the API is the control. */
  canEdit: boolean
  hours: Record<Weekday, string[]>
  rules: BookingRules
  /** Closures from today on, earliest first. */
  closures: Closure[]
  /** Replace one day's shifts (an empty list closes the day). False when the request failed. */
  setDay: (day: Weekday, shifts: string[]) => Promise<boolean>
  /** Copy the first open day to every open day. The day copied from, `null` when no day is open, `false` when the request failed. */
  copyAll: () => Promise<Weekday | null | false>
  setRules: (patch: Partial<BookingRules>) => Promise<boolean>
  addClosure: (closure: Closure) => Promise<AddClosureResult>
}

const sortShifts = (s: string[]) => [...s].sort((a, b) => shiftRange(a)[0] - shiftRange(b)[0])

const toShifts = (d: ApiScheduleDay) => d.shifts.map((s) => `${s.start}–${s.end}`)
const toWire = (shifts: string[]): ApiScheduleDay["shifts"] => shifts.map((s) => ({ start: s.slice(0, 5), end: s.slice(6, 11) }))

const hoursOf = (days: ApiScheduleDay[]): Record<Weekday, string[]> => {
  const out = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] } as Record<Weekday, string[]>
  for (const d of days) {
    const w = WEEKDAYS[d.weekday]
    if (w) out[w] = toShifts(d)
  }
  return out
}

const rulesOf = (r: ApiSchedule["rules"]): BookingRules => ({
  slotMin: r.slot_minutes,
  gapMin: r.gap_minutes,
  maxDaysAhead: r.max_days_ahead,
  online: r.online_booking,
  nabdi: false,
  walkIns: r.walk_ins,
  walkInsPerHour: r.walk_ins_per_hour,
})

const closureOf = (c: ApiClosure): Closure => ({ date: c.date, reason: { en: c.reason, ar: c.reason }, kind: c.kind === "half_day" ? "halfDay" : "holiday" })

const WIRE: Record<keyof BookingRules, keyof ApiBookingRulesChange | null> = {
  slotMin: "slot_minutes",
  gapMin: "gap_minutes",
  maxDaysAhead: "max_days_ahead",
  online: "online_booking",
  nabdi: null,
  walkIns: "walk_ins",
  walkInsPerHour: null,
}

const changeOf = (patch: Partial<BookingRules>): ApiBookingRulesChange => {
  const out: Record<string, number | boolean> = {}
  for (const [k, v] of Object.entries(patch) as [keyof BookingRules, number | boolean][]) {
    const name = WIRE[k]
    if (name) out[name] = v
  }
  return out as ApiBookingRulesChange
}

type Loaded = { key: string; attempt: number; hours: Record<Weekday, string[]>; rules: BookingRules; closures: Closure[] }

/** `markHours` tells the clinic frame that the clinic has hours (true) or none left (false), so its checklist follows. */
export function useSchedule(clinic: Clinic, markHours: (done: boolean) => void): ScheduleSource {
  const live = !!clinic.live
  const key = clinic.key
  const canEditLive = useCanEditClinics()

  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const request = `${key}|${attempt}`

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    getClinicSchedule(key, ctl.signal).then(
      (res) => {
        setFailed(null)
        setGot({ key, attempt, hours: hoursOf(res.data.days), rules: rulesOf(res.data.rules), closures: res.data.closures.map(closureOf) })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(request)
      }
    )
    return () => ctl.abort()
  }, [live, key, attempt, request])

  const reload = React.useCallback(() => {
    setGot(null)
    setFailed(null)
    setAttempt((n) => n + 1)
  }, [])

  const current = got && got.key === key && got.attempt === attempt ? got : null
  const hours = live ? (current?.hours ?? hoursOf([])) : clinic.hours
  const rules = live ? (current?.rules ?? clinic.rules) : clinic.rules
  const closures = React.useMemo(
    () => (live ? (current?.closures ?? []) : clinic.closures.filter((x) => x.date >= CLINICS_TODAY).sort((a, z) => a.date.localeCompare(z.date))),
    [live, current, clinic.closures]
  )

  // Always read the latest loaded values inside the callbacks, whatever the render they were made in.
  const latest = React.useRef(current)
  React.useEffect(() => {
    latest.current = current
  })

  // Changes merge into the latest state, so two quick changes to different days or rules do not undo each other.
  const patch = React.useCallback((fn: (g: Loaded) => Partial<Pick<Loaded, "hours" | "rules" | "closures">>) => setGot((g) => (g ? { ...g, ...fn(g) } : g)), [])

  const setDay = React.useCallback(
    async (day: Weekday, shifts: string[]) => {
      const next = sortShifts(shifts)
      if (!live) {
        updateClinic(key, (x) => ({ hours: { ...x.hours, [day]: next } }))
        return true
      }
      const before = latest.current?.hours[day] ?? []
      patch((g) => ({ hours: { ...g.hours, [day]: next } }))
      try {
        const res = await saveClinicHours(key, [{ weekday: WEEKDAYS.indexOf(day), shifts: toWire(next) }])
        const saved = hoursOf(res.data.days)
        patch((g) => ({ hours: { ...g.hours, [day]: saved[day] } }))
        markHours(WEEKDAYS.some((d) => saved[d].length > 0))
        return true
      } catch {
        patch((g) => ({ hours: { ...g.hours, [day]: before } }))
        return false
      }
    },
    [live, key, patch, markHours]
  )

  const copyAll = React.useCallback(async () => {
    const base = live ? (latest.current?.hours ?? hoursOf([])) : clinic.hours
    const source = WEEKDAYS.find((d) => base[d].length)
    if (!source) return null
    const next = { ...base }
    for (const d of WEEKDAYS) if (next[d].length) next[d] = [...base[source]]
    if (!live) {
      updateClinic(key, { hours: next })
      return source
    }
    patch(() => ({ hours: next }))
    try {
      const res = await saveClinicHours(
        key,
        WEEKDAYS.map((d, i) => ({ weekday: i, shifts: toWire(next[d]) }))
      )
      patch(() => ({ hours: hoursOf(res.data.days) }))
      return source
    } catch {
      patch(() => ({ hours: base }))
      return false as const
    }
  }, [live, key, clinic.hours, patch])

  const setRules = React.useCallback(
    async (change: Partial<BookingRules>) => {
      if (!live) {
        updateClinic(key, (x) => ({ rules: { ...x.rules, ...change } }))
        return true
      }
      const before = latest.current?.rules
      if (!before) return false
      patch((g) => ({ rules: { ...g.rules, ...change } }))
      try {
        const res = await saveClinicBookingRules(key, changeOf(change))
        patch(() => ({ rules: rulesOf(res.data) }))
        return true
      } catch {
        const back: Partial<BookingRules> = {}
        for (const k of Object.keys(change) as (keyof BookingRules)[]) Object.assign(back, { [k]: before[k] })
        patch((g) => ({ rules: { ...g.rules, ...back } }))
        return false
      }
    },
    [live, key, patch]
  )

  const addClosure = React.useCallback(
    async (closure: Closure): Promise<AddClosureResult> => {
      if (!live) {
        updateClinic(key, (x) => ({ closures: [...x.closures, closure] }))
        return "ok"
      }
      try {
        const res = await addClinicClosure(key, { date: closure.date, reason: closure.reason.en, kind: closure.kind === "halfDay" ? "half_day" : "holiday" })
        const added = closureOf(res.data)
        patch((g) => ({ closures: [...g.closures, added].sort((a, z) => a.date.localeCompare(z.date)) }))
        return "ok"
      } catch (e) {
        return e instanceof ApiError && e.status === 422 && e.fieldErrors?.date ? "exists" : "failed"
      }
    },
    [live, key, patch]
  )

  return {
    live,
    state: !live ? "ready" : failed === request ? "error" : current ? "ready" : "loading",
    reload,
    canEdit: !live || canEditLive,
    hours,
    rules,
    closures,
    setDay,
    copyAll,
    setRules,
    addClosure,
  }
}
