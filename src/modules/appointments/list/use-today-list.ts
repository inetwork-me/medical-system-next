"use client"

import * as React from "react"

import { ApiError, getAppointmentTabCounts, listAppointments, type ApiApptChip, type ApiApptList, type ApiApptListRow, type ApiApptPlace, type ApiApptTabCounts } from "@/lib/api"

const PAGE = 10
const REFRESH_MS = 30_000
/** A focus or visibility event this soon after a fetch is ignored. */
const QUIET_MS = 5_000
const BIG = 100

export type TodayListState = {
  /** The last answer (it also feeds the KPI cards while another chip or page loads). */
  list: ApiApptList | null
  /** The module tab numbers (GET /api/appointments/tab-counts). */
  tabs: ApiApptTabCounts | null
  /** The page in view (clamped to the last page the server reports). */
  page: number
  /** The rows of the chip and page asked for; null while they load. */
  rows: ApiApptListRow[] | null
  /** The first page of the chip, for the compact list. */
  head: ApiApptListRow[] | null
  /** True when the first answer failed. */
  failed: boolean
  /** Every row of the chip, loaded when "Show all" is pressed on narrow screens. */
  all: ApiApptListRow[] | null
  loadingAll: boolean
  showAll: () => void
  forgetAll: () => void
  /** After the user's own action or "Try again": re-reads the page and the "Show all" set. */
  reload: () => void
}

type Result = { view: string; page: number; res: ApiApptList }

/**
 * Today's appointments for a chip and a visit type, one server page at a time. The 30 s timer and a returning tab re-read only the page in view
 * and the tab numbers; the "Show all" set is re-read only when it is pressed or after the user's own action. Focus events
 * within 5 s of the last fetch are ignored. A chip or page change aborts the request in flight.
 */
export function useTodayList(chip: ApiApptChip, place: ApiApptPlace | null, wanted: number): TodayListState {
  /** What the answers belong to. */
  const view = `${chip}/${place ?? ""}`
  const [result, setResult] = React.useState<Result | null>(null)
  const [headOf, setHeadOf] = React.useState<{ view: string; rows: ApiApptListRow[] } | null>(null)
  const [tabs, setTabs] = React.useState<ApiApptTabCounts | null>(null)
  const [failedFor, setFailedFor] = React.useState<string | null>(null)
  const [allOf, setAllOf] = React.useState<{ view: string; rows: ApiApptListRow[] | null } | null>(null)
  const [tick, setTick] = React.useState(0)
  const [userTick, setUserTick] = React.useState(0)
  const lastFetch = React.useRef(0)

  // Never ask for a page past the last one the server reported for this chip.
  const lastKnown = result && result.view === view ? result.res.meta.last_page : null
  const page = lastKnown !== null && lastKnown >= 1 ? Math.min(wanted, lastKnown) : wanted
  const failKey = `${view}:${page}#${userTick}`

  const reload = React.useCallback(() => {
    setUserTick((n) => n + 1)
    setTick((n) => n + 1)
  }, [])

  React.useEffect(() => {
    const ctl = new AbortController()
    lastFetch.current = Date.now()
    listAppointments(chip, page, PAGE, place, ctl.signal)
      .then((res) => {
        setResult({ view, page, res })
        setFailedFor(null)
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setFailedFor(`${view}:${page}#${userTick}`)
      })
    getAppointmentTabCounts(ctl.signal).then(
      (r) => setTabs(r.data),
      () => undefined
    )
    return () => ctl.abort()
  }, [chip, place, view, page, tick, userTick])

  // The compact list always starts from the first page, whatever page the table is on.
  React.useEffect(() => {
    if (page === 1) return
    const ctl = new AbortController()
    listAppointments(chip, 1, PAGE, place, ctl.signal).then(
      (res) => setHeadOf({ view, rows: res.data }),
      () => undefined
    )
    return () => ctl.abort()
  }, [chip, place, view, page, tick, userTick])

  const wantAll = allOf?.view === view
  React.useEffect(() => {
    if (!wantAll) return
    const ctl = new AbortController()
    const run = async () => {
      try {
        const rows: ApiApptListRow[] = []
        for (let p = 1; p <= 20; p++) {
          const res = await listAppointments(chip, p, BIG, place, ctl.signal)
          rows.push(...res.data)
          if (p >= res.meta.last_page) break
        }
        setAllOf({ view, rows })
      } catch {
        /* the first 10 stay on screen */
      }
    }
    void run()
    return () => ctl.abort()
    // Re-read only when "Show all" is pressed (wantAll) or after the user's own action (userTick), never on the timer.
  }, [chip, place, view, wantAll, userTick])

  React.useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - lastFetch.current < QUIET_MS) return
      setTick((n) => n + 1)
    }
    const timer = window.setInterval(again, REFRESH_MS)
    document.addEventListener("visibilitychange", again)
    window.addEventListener("focus", again)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", again)
      window.removeEventListener("focus", again)
    }
  }, [])

  const showAll = React.useCallback(() => setAllOf({ view, rows: null }), [view])
  const forgetAll = React.useCallback(() => setAllOf(null), [])
  const fresh = result && result.view === view && result.page === page ? result.res.data : null
  const head = page === 1 ? fresh : headOf?.view === view ? headOf.rows : null

  return {
    list: result?.res ?? null,
    tabs,
    page,
    rows: fresh,
    head,
    failed: failedFor === failKey && fresh === null,
    all: wantAll ? (allOf?.rows ?? null) : null,
    loadingAll: wantAll && allOf?.rows === null,
    showAll,
    forgetAll,
    reload,
  }
}
