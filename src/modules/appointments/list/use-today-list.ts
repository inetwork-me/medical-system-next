"use client"

import * as React from "react"

import { ApiError, listAppointments, type ApiApptChip, type ApiApptList, type ApiApptRow } from "@/lib/api"

const PAGE = 10
const REFRESH_MS = 30_000
const BIG = 100

export type TodayListState = {
  /** The last answer (it also feeds the KPI cards while another chip or page loads). */
  list: ApiApptList | null
  /** The rows of the chip and page asked for; null while they load. */
  rows: ApiApptRow[] | null
  /** True while no answer has come for the first time and the request failed. */
  failed: boolean
  /** Every row of the chip, loaded when "Show all" is pressed on narrow screens. */
  all: ApiApptRow[] | null
  loadingAll: boolean
  showAll: () => void
  reload: () => void
}

type Result = { chip: ApiApptChip; page: number; res: ApiApptList }

/**
 * Today's appointments for a chip, one server page at a time. Refreshes when the tab regains focus and every 30 seconds; a
 * chip or page change aborts the request in flight. "Show all" reads the rest of the chip in pages of 100.
 */
export function useTodayList(chip: ApiApptChip, page: number): TodayListState {
  const [result, setResult] = React.useState<Result | null>(null)
  const [failedFor, setFailedFor] = React.useState<string | null>(null)
  const [allOf, setAllOf] = React.useState<{ chip: ApiApptChip; rows: ApiApptRow[] | null } | null>(null)
  const [tick, setTick] = React.useState(0)
  const key = `${chip}:${page}`

  const reload = React.useCallback(() => setTick((n) => n + 1), [])

  React.useEffect(() => {
    const ctl = new AbortController()
    listAppointments(chip, page, PAGE, ctl.signal)
      .then((res) => {
        setResult({ chip, page, res })
        setFailedFor(null)
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setFailedFor(`${chip}:${page}`)
      })
    return () => ctl.abort()
  }, [chip, page, tick])

  const wantAll = allOf?.chip === chip
  React.useEffect(() => {
    if (!wantAll) return
    const ctl = new AbortController()
    const run = async () => {
      try {
        const rows: ApiApptRow[] = []
        for (let p = 1; p <= 20; p++) {
          const res = await listAppointments(chip, p, BIG, ctl.signal)
          rows.push(...res.data)
          if (p >= res.meta.last_page) break
        }
        setAllOf({ chip, rows })
      } catch {
        /* the first 10 stay on screen */
      }
    }
    void run()
    return () => ctl.abort()
  }, [chip, wantAll, tick])

  React.useEffect(() => {
    const again = () => {
      if (document.visibilityState === "visible") setTick((n) => n + 1)
    }
    const timer = window.setInterval(again, REFRESH_MS)
    document.addEventListener("visibilitychange", again)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", again)
    }
  }, [])

  const showAll = React.useCallback(() => setAllOf({ chip, rows: null }), [chip])
  const fresh = result && result.chip === chip && result.page === page ? result.res.data : null

  return {
    list: result?.res ?? null,
    rows: fresh,
    failed: failedFor === key && fresh === null,
    all: wantAll ? (allOf?.rows ?? null) : null,
    loadingAll: wantAll && allOf?.rows === null,
    showAll,
    reload,
  }
}
