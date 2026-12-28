"use client"

import * as React from "react"

import type { ApiApptRow } from "@/lib/api"
import { CalendarDataContext, toAppt, useClock, type CalAppt, type CalendarData, type Clock } from "../calendar/data"

const noop = () => undefined

/**
 * Gives the calendar's dialogs (details, check in, reschedule, no-show, cancel) what they read from the calendar screen, backed by
 * the list: the dialogs read the appointment from the API themselves, a change they make is kept here until the list is read again,
 * and `reload` re-reads the list. `rows` changes each time the list brings a new page, which drops the kept changes.
 * `clock` is the server's clock when the page has it; without it the browser's is used.
 */
export function ListOverlayData({ rows, reload, clock: given, children }: { rows: unknown; reload: () => void; clock?: Clock; children: React.ReactNode }) {
  const own = useClock()
  const clock = given ?? own
  const [applied, setApplied] = React.useState<{ rows: unknown; map: Map<number, CalAppt> }>({ rows, map: new Map() })
  const map = React.useMemo(() => (applied.rows === rows ? applied.map : new Map<number, CalAppt>()), [applied, rows])

  const value = React.useMemo<CalendarData>(() => {
    const state = { loading: false, error: false, refreshing: false, reload }
    return {
      clock,
      doctors: [],
      shown: [],
      doctorsState: { loading: false, error: false, reload: noop },
      rows: [],
      rowsState: state,
      overdue: [],
      rowsOn: () => [],
      rowById: (id) => map.get(id),
      days: [],
      daysState: { loading: false, error: false, reload: noop },
      grid: { start: 8 * 60, end: 16 * 60 },
      apply: (row: ApiApptRow) => {
        const a = toAppt(row)
        setApplied((prev) => {
          const next = new Map(prev.rows === rows ? prev.map : [])
          next.set(a.id, a)
          return { rows, map: next }
        })
        reload()
        return a
      },
      range: null,
    }
  }, [clock, map, reload, rows])

  return <CalendarDataContext.Provider value={value}>{children}</CalendarDataContext.Provider>
}
