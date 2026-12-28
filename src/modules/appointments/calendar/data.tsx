"use client"

import * as React from "react"

import {
  getAppointmentDayCounts,
  getAppointmentRows,
  getAppointmentTabCounts,
  getBoardDoctors,
  type ApiApptRow,
  type ApiApptStatus,
  type ApiBoardDoctor,
  type ApiDayCount,
  type ApiHomeOverdue,
} from "@/lib/api"
import type { Bi } from "@/lib/mock/bi"
import { addDays, addMonths, weekStart, type ApptStatus } from "../data"
import type { CalendarView } from "./params"

/* ================================================================== shapes the screen draws */

/** One appointment on the calendar (the API row, with the status in the words the screen's messages use). */
export type CalAppt = {
  id: number
  date: string
  doctor: number
  /** Minutes after midnight (Asia/Riyadh) */
  start: number
  duration: number
  patient: { id: number; mrn: string; name: Bi }
  reason: Bi | null
  status: ApptStatus
  telehealth: boolean
  /** Minute the patient arrived (arrived) or was called in (with doctor): the waiting timer reads it. */
  since?: number
  room: string | null
  version: number
  /** Where a home visit goes and how far it is (HOM-06). */
  home: ApiApptRow["home"]
}

export type CalDoctor = {
  id: number
  initials: string
  name: Bi
  clinic: Bi
  color: string
  room: string | null
  breaks: { start: number; duration: number }[]
  /** The API's count for the date (not cancelled); the board prefers the rows it holds. */
  count: number
}

const STATUS: Record<ApiApptStatus, ApptStatus> = {
  booked: "booked",
  confirmed: "confirmed",
  arrived: "arrived",
  with_doctor: "withDoctor",
  completed: "completed",
  no_show: "noShow",
  cancelled: "cancelled",
}

export const toStatus = (s: ApiApptStatus): ApptStatus => STATUS[s]

export const toAppt = (r: ApiApptRow): CalAppt => ({
  id: r.id,
  date: r.date,
  doctor: r.doctor_id,
  start: r.start,
  duration: r.duration,
  patient: {
    id: r.patient.id,
    mrn: r.patient.mrn,
    name: { en: r.patient.name_en, ar: r.patient.name_ar },
  },
  reason: r.reason,
  status: toStatus(r.status),
  telehealth: r.telehealth,
  since: r.since ?? undefined,
  room: r.room,
  version: r.version,
  home: r.home,
})

const toDoctor = (d: ApiBoardDoctor, i: number): CalDoctor => ({
  id: d.id,
  initials: d.initials,
  name: { en: d.name_en, ar: d.name_ar },
  clinic: { en: d.clinic_en ?? "", ar: d.clinic_ar ?? d.clinic_en ?? "" },
  color: `var(--chart-${(i % 5) + 1})`,
  room: d.room,
  breaks: d.breaks.map((b) => ({ start: b.start, duration: b.minutes })),
  count: d.appointments,
})

/* ================================================================== the clock (Asia/Riyadh) */

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Riyadh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

export type Clock = { today: string; nowMin: number; nowLabel: string }

/** Today's date and the minute of the day in Riyadh, built from the parts so no locale or digit set can change them. */
export function riyadhNow(date = new Date()): Clock {
  const p = Object.fromEntries(
    fmt.formatToParts(date).map((x) => [x.type, x.value]),
  )
  const nowMin = Number(p.hour) * 60 + Number(p.minute)
  return {
    today: `${p.year}-${p.month}-${p.day}`,
    nowMin,
    nowLabel: `${p.hour}:${p.minute}`,
  }
}

/** The clock, refreshed every 30 seconds so the "now" line and the waiting timers move. */
export function useClock(): Clock {
  const [clock, setClock] = React.useState<Clock>(() => riyadhNow())
  React.useEffect(() => {
    const id = window.setInterval(() => {
      const n = riyadhNow()
      setClock((c) =>
        c.nowLabel === n.nowLabel && c.today === n.today ? c : n,
      )
    }, 30_000)
    return () => window.clearInterval(id)
  }, [])
  return clock
}

/* ================================================================== a small cache with stale-while-revalidate */

type Entry = {
  data?: unknown
  at: number
  loading: boolean
  error: boolean
  meta?: unknown
}

/** One cache per calendar screen: lives and dies with it, so nothing about a patient outlives the page. */
function createStore() {
  const map = new Map<string, Entry>()
  const subs = new Set<() => void>()
  let version = 0
  const emit = () => {
    version++
    subs.forEach((f) => f())
  }
  /** One request in flight per entry, so it can be aborted when the entry is no longer looked at. */
  const inflight = new Map<string, AbortController>()
  /** Counts every change applied to the cache: a read that started before a change is not allowed to overwrite it. */
  let epoch = 0
  const run = async (
    key: string,
    fn: (signal: AbortSignal) => Promise<unknown>,
    meta?: unknown,
  ) => {
    const cur = map.get(key)
    if (cur?.loading) return
    const ctl = new AbortController()
    inflight.set(key, ctl)
    map.set(key, {
      ...cur,
      at: cur?.at ?? 0,
      loading: true,
      error: false,
      meta,
    })
    emit()
    try {
      let data: unknown
      let current = false
      for (let i = 0; i < 3 && !current; i++) {
        const started = epoch
        data = await fn(ctl.signal)
        current = started === epoch
      }
      if (inflight.get(key) !== ctl) return
      const c = map.get(key)
      map.set(
        key,
        current
          ? { data, at: Date.now(), loading: false, error: false, meta }
          : { ...c, at: 0, loading: false, error: false, meta },
      )
    } catch {
      if (inflight.get(key) !== ctl) return
      const c = map.get(key)
      map.set(key, { ...c, at: c?.at ?? 0, loading: false, error: true, meta })
    }
    inflight.delete(key)
    emit()
  }
  const abort = (key: string | null) => {
    const ctl = key ? inflight.get(key) : undefined
    if (!key || !ctl) return
    ctl.abort()
    inflight.delete(key)
    const e = map.get(key)
    if (e) map.set(key, { ...e, loading: false })
  }
  return {
    subscribe: (f: () => void) => {
      subs.add(f)
      return () => void subs.delete(f)
    },
    version: () => version,
    get: (key: string | null) => (key ? map.get(key) : undefined),
    run,
    abort,
    abortAll: () => {
      for (const k of [...inflight.keys()]) abort(k)
    },
    fresh: (key: string, maxAge: number) => {
      const e = map.get(key)
      return !!e && !e.error && Date.now() - e.at < maxAge
    },
    /** Rewrites the data of every entry whose key starts with `prefix`. */
    patch: (prefix: string, fn: (data: unknown, meta: unknown) => unknown) => {
      epoch++
      for (const [k, e] of map)
        if (k.startsWith(prefix) && e.data !== undefined)
          map.set(k, { ...e, data: fn(e.data, e.meta) })
      emit()
    },
    /** Marks entries old so the next look re-reads them. */
    stale: (prefix: string) => {
      epoch++
      for (const [k, e] of map)
        if (k.startsWith(prefix)) map.set(k, { ...e, at: 0 })
    },
  }
}
type Store = ReturnType<typeof createStore>

const FRESH = 20_000
const POLL = 60_000

type Load<T> = {
  data: T | undefined
  loading: boolean
  error: boolean
  refreshing: boolean
  reload: () => void
}

/** Reads one cache entry: shows what it holds at once, re-reads it when it is old, and again every minute and on focus. */
function useEntry<T>(
  store: Store,
  key: string | null,
  fn: (signal: AbortSignal) => Promise<T>,
  meta?: unknown,
): Load<T> {
  React.useSyncExternalStore(store.subscribe, store.version, () => 0)
  const load = React.useRef(fn)
  const info = React.useRef(meta)
  React.useEffect(() => {
    load.current = fn
    info.current = meta
  })
  const read = React.useCallback(
    (force: boolean) => {
      if (!key) return
      if (!force && store.fresh(key, FRESH)) return
      void store.run(key, (signal) => load.current(signal), info.current)
    },
    [store, key],
  )
  React.useEffect(() => {
    read(false)
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") read(true)
    }, POLL)
    const back = () => {
      if (document.visibilityState === "visible") read(false)
    }
    // A change made on the screen marks the counts old: a stale entry is read again at once.
    const changed = () => read(false)
    document.addEventListener("visibilitychange", back)
    window.addEventListener("focus", back)
    window.addEventListener("appointments:changed", changed)
    return () => {
      window.clearInterval(tick)
      document.removeEventListener("visibilitychange", back)
      window.removeEventListener("focus", back)
      window.removeEventListener("appointments:changed", changed)
      store.abort(key)
    }
  }, [read, store, key])
  const e = store.get(key)
  const data = e?.data as T | undefined
  return {
    data,
    loading: !!key && data === undefined && !e?.error,
    error: !!e?.error && data === undefined,
    refreshing: !!e?.loading && data !== undefined,
    reload: () => read(true),
  }
}

/* ================================================================== fetchers */

export type RowsMeta = { from: string; to: string; ids: number[] }

/** The rows of a range and the home visits that should have ended by now, which come with every range. */
type Range = { rows: CalAppt[]; overdue: ApiHomeOverdue[] }
const NONE: Range = { rows: [], overdue: [] }

/** Every page of the range, one after the other (a day of the busiest branch is one page). */
export async function fetchRange(
  { from, to, ids }: RowsMeta,
  signal?: AbortSignal,
): Promise<Range> {
  const first = await getAppointmentRows(from, to, ids, 1, signal)
  const rows = first.data.map(toAppt)
  for (let page = 2; page <= first.meta.last_page; page++)
    rows.push(
      ...(await getAppointmentRows(from, to, ids, page, signal)).data.map(
        toAppt,
      ),
    )
  return { rows, overdue: first.meta.home_overdue }
}

const rowsKey = (m: RowsMeta) => `rows|${m.from}|${m.to}|${m.ids.join(",")}`

/** Sunday to Thursday, the days the week board shows. */
const weekRange = (date: string) => {
  const sunday = weekStart(date)
  return { from: sunday, to: addDays(sunday, 4) }
}

/* ================================================================== the calendar's data */

export type CalendarData = {
  clock: Clock
  /** Doctors of the board for the picked date (all of them; `shown` has the ticked ones). */
  doctors: CalDoctor[]
  shown: CalDoctor[]
  doctorsState: { loading: boolean; error: boolean; reload: () => void }
  /** Rows of the visible range (all doctors on the Day view, the week's doctor on the Week view). */
  rows: CalAppt[]
  rowsState: {
    loading: boolean
    error: boolean
    refreshing: boolean
    reload: () => void
  }
  /** Home visits that should have ended half an hour ago (D440). */
  overdue: ApiHomeOverdue[]
  rowsOn: (date: string) => CalAppt[]
  rowById: (id: number) => CalAppt | undefined
  /** The Day-view counts of the month grid. */
  days: ApiDayCount[]
  daysState: { loading: boolean; error: boolean; reload: () => void }
  /** The hours the board draws: 08:00 to 16:00, wider only when an appointment falls outside them. */
  grid: { start: number; end: number }
  /** Puts a row the API answered into every range that holds it and refreshes the tab counts. */
  apply: (row: ApiApptRow) => CalAppt
  /** The range the rows were read for (the export reads it again, page by page). */
  range: { from: string; to: string } | null
}

export const CalendarDataContext = React.createContext<CalendarData | null>(
  null,
)

export function useCalendarContext(): CalendarData {
  const ctx = React.useContext(CalendarDataContext)
  if (!ctx) throw new Error("useCalendarContext needs the calendar screen")
  return ctx
}

export function useCalendarData({
  view,
  date,
  hidden,
}: {
  view: CalendarView
  date: string
  hidden: number[]
}): CalendarData {
  const store = React.useMemo(() => createStore(), [])
  const clock = useClock()

  const doctorsQ = useEntry(
    store,
    `doctors|${date}`,
    async (s) => (await getBoardDoctors(date, s)).data,
  )
  const doctors = React.useMemo(
    () => (doctorsQ.data ?? []).map(toDoctor),
    [doctorsQ.data],
  )
  const shown = React.useMemo(
    () => doctors.filter((d) => !hidden.includes(d.id)),
    [doctors, hidden],
  )
  const weekDoctor = shown[0]?.id

  const meta: RowsMeta | null =
    view === "day"
      ? { from: date, to: date, ids: [] }
      : view === "week" && weekDoctor !== undefined
        ? { ...weekRange(date), ids: [weekDoctor] }
        : null
  const key = meta ? rowsKey(meta) : null
  const rowsQ = useEntry(store, key, (s) => fetchRange(meta!, s), meta)
  const { rows, overdue } = rowsQ.data ?? NONE

  const month = date.slice(0, 7)
  const daysQ = useEntry(
    store,
    view === "month" ? `days|${month}` : null,
    async (s) => (await getAppointmentDayCounts(month, s)).data,
  )

  // The next and the previous period are read ahead, so the arrows feel instant.
  React.useEffect(() => {
    if (!rowsQ.data && !daysQ.data) return
    const ahead: [
      string,
      (signal: AbortSignal) => Promise<unknown>,
      unknown?,
    ][] = []
    for (const k of [-1, 1]) {
      if (view === "day") {
        const m = { from: addDays(date, k), to: addDays(date, k), ids: [] }
        ahead.push([rowsKey(m), (s) => fetchRange(m, s), m])
      } else if (view === "week" && weekDoctor !== undefined) {
        const m = { ...weekRange(addDays(date, 7 * k)), ids: [weekDoctor] }
        ahead.push([rowsKey(m), (s) => fetchRange(m, s), m])
      } else if (view === "month") {
        const next = addMonths(date, k).slice(0, 7)
        ahead.push([
          `days|${next}`,
          async (s) => (await getAppointmentDayCounts(next, s)).data,
        ])
      }
    }
    for (const [k, fn, m] of ahead)
      if (!store.fresh(k, FRESH) && !store.get(k)?.loading)
        void store.run(k, fn, m)
    return () => {
      for (const [k] of ahead) store.abort(k)
    }
  }, [store, view, date, weekDoctor, rowsQ.data, daysQ.data])

  // Leaving the screen stops every read still running.
  React.useEffect(() => () => store.abortAll(), [store])

  const apply = React.useCallback(
    (api: ApiApptRow) => {
      const row = toAppt(api)
      store.patch("rows|", (data, m) => {
        const { from, to, ids } = m as RowsMeta
        const old = data as Range
        const next = old.rows.filter((r) => r.id !== row.id)
        if (
          row.date >= from &&
          row.date <= to &&
          (!ids.length || ids.includes(row.doctor))
        )
          next.push(row)
        return {
          rows: next.sort(
            (a, b) => a.date.localeCompare(b.date) || a.start - b.start,
          ),
          overdue: old.overdue.filter(
            (o) => o.appointment_id !== row.id || row.home?.overdue,
          ),
        }
      })
      store.stale("days|")
      store.stale("doctors|")
      window.dispatchEvent(new Event("appointments:changed"))
      return row
    },
    [store],
  )

  const rowsOn = React.useCallback(
    (d: string) => rows.filter((r) => r.date === d),
    [rows],
  )
  const rowById = React.useCallback(
    (id: number) => rows.find((r) => r.id === id),
    [rows],
  )

  const grid = React.useMemo(() => {
    let start = 8 * 60
    let end = 16 * 60
    for (const r of rows) {
      start = Math.min(start, Math.floor(r.start / 60) * 60)
      end = Math.max(end, Math.ceil((r.start + r.duration) / 60) * 60)
    }
    return { start, end: Math.min(end, 24 * 60) }
  }, [rows])

  return {
    clock,
    doctors,
    shown,
    doctorsState: {
      loading: doctorsQ.loading,
      error: doctorsQ.error,
      reload: doctorsQ.reload,
    },
    rows,
    rowsState: {
      loading: rowsQ.loading || (view === "week" && !meta && doctorsQ.loading),
      error: rowsQ.error,
      refreshing: rowsQ.refreshing,
      reload: rowsQ.reload,
    },
    overdue,
    rowsOn,
    rowById,
    days: daysQ.data ?? [],
    daysState: {
      loading: daysQ.loading,
      error: daysQ.error,
      reload: daysQ.reload,
    },
    grid,
    apply,
    range: meta ? { from: meta.from, to: meta.to } : null,
  }
}

/* ================================================================== the tab counts (every Appointments tab) */

/** Today's appointments and the arrived patients for the module tabs: one small request per page view, again after a change. */
type TabCounts = { calendar: number; list: number; waiting: number }

/** The last numbers read in this browser tab: the next page view starts from them instead of from nothing. */
let lastTabCounts: TabCounts | null = null

/** `enabled` is false in the sample build (mock mode), where the tabs show the sample numbers and nothing is requested. */
export function useTabCounts(enabled = true): TabCounts | null {
  const [counts, setCounts] = React.useState<TabCounts | null>(lastTabCounts)
  React.useEffect(() => {
    if (!enabled) return
    let ctl: AbortController | null = null
    const read = () => {
      ctl?.abort()
      const mine = new AbortController()
      ctl = mine
      getAppointmentTabCounts(mine.signal)
        .then((r) => {
          if (mine.signal.aborted) return
          lastTabCounts = {
            calendar: r.data.calendar,
            list: r.data.list,
            waiting: r.data.waiting,
          }
          setCounts(lastTabCounts)
        })
        .catch(() => undefined)
    }
    read()
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") read()
    }, POLL)
    window.addEventListener("appointments:changed", read)
    return () => {
      ctl?.abort()
      window.clearInterval(tick)
      window.removeEventListener("appointments:changed", read)
    }
  }, [enabled])
  return enabled ? counts : null
}
