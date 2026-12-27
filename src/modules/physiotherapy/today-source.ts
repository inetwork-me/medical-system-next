"use client"

import * as React from "react"

import {
  getPhysioTodaySummary,
  listPhysioSessions,
  type ApiPhysioCareType,
  type ApiPhysioSessionFilter,
  type ApiPhysioSession,
  type ApiPhysioTodaySummary,
} from "@/lib/api"
import type { CareType } from "./types"

/** Data of the Physiotherapy day on the real API: one summary call and one list call, refreshed every 20 seconds while the tab is visible. */

const REFRESH_MS = 20_000
/** The search box waits this long after the last key. */
const SEARCH_WAIT = 150
/** The largest page the server gives (used for the printed list). */
const PRINT_PAGE = 50

/** The kind of care of the API as the chips and texts name it. */
export const CARE_TYPE: Record<ApiPhysioCareType, CareType> = { after_surgery: "post_op", clinic: "clinic", pediatric: "pediatric" }

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

type Loaded = { key: string; pages: ApiPhysioSession[][]; total: number }

export type PhysioTodaySource = {
  summary: ApiPhysioTodaySummary | null
  summaryFailed: boolean
  rows: ApiPhysioSession[]
  total: number
  state: "loading" | "error" | "ready"
  /** A new filter or search is on its way; the old rows stay until it lands. */
  busy: boolean
  loadingMore: boolean
  hasMore: boolean
  showMore: () => void
  reload: () => void
  /** Ask again for the counts and the rows shown (after a check-in). */
  refresh: () => void
  /** The clock the status lines count from (moves with each refresh). */
  now: number
  /** Take a changed session (after Start, End, Missed or Rebook) into the list and ask for fresh counts. */
  applySession: (session: ApiPhysioSession) => void
}

/** Every session of the filter and the search, for the printed list. */
export async function allPhysioSessions(status: ApiPhysioSessionFilter, search: string): Promise<ApiPhysioSession[]> {
  const rows: ApiPhysioSession[] = []
  for (let page = 1; ; page++) {
    const res = await listPhysioSessions({ status, search, page, perPage: PRINT_PAGE })
    rows.push(...res.data)
    if (page >= res.meta.last_page) return rows
  }
}

/**
 * The day: the summary (cards and the five counts) and the pages of the list for one filter and search. "Show more" adds the next
 * server page under the rows. The refresh asks again for the summary and every page already shown, and keeps the filter, the search,
 * the scroll and an open dialog. `perPage` is null until the page knows its width (8 rows wide, 6 narrow).
 */
export function usePhysioToday(filter: ApiPhysioSessionFilter, query: string, perPage: number | null): PhysioTodaySource {
  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const [tick, setTick] = React.useState(0)
  const [now, setNow] = React.useState(() => Date.now())
  const search = dq.trim()
  const key = `${filter}|${search}|${perPage}|${attempt}`

  /* ---- summary ---- */
  const [summary, setSummary] = React.useState<ApiPhysioTodaySummary | null>(null)
  const [summaryFailed, setSummaryFailed] = React.useState(false)
  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioTodaySummary(tick > 0, ctl.signal).then(
      (res) => {
        setSummary(res.data)
        setSummaryFailed(false)
        setNow(Date.now())
      },
      (e) => {
        if (!aborted(e)) setSummaryFailed(true)
      }
    )
    return () => ctl.abort()
  }, [tick, attempt])

  /* ---- first page of a new view ---- */
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  // What the refresh needs to know without re-running the first-page effect.
  const shown = React.useRef({ key: "", pages: 0 })

  React.useEffect(() => {
    if (perPage === null) return
    const ctl = new AbortController()
    listPhysioSessions({ status: filter, search, page: 1, perPage }, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ key, pages: [res.data], total: res.meta.total })
        shown.current = { key, pages: 1 }
      },
      (e) => {
        if (!aborted(e)) setFailed(key)
      }
    )
    return () => ctl.abort()
  }, [filter, search, perPage, key])

  /* ---- the refresh: the pages already shown, again ---- */
  React.useEffect(() => {
    if (tick === 0 || perPage === null || shown.current.key !== key) return
    const ctl = new AbortController()
    const pages = shown.current.pages
    Promise.all(Array.from({ length: pages }, (_, i) => listPhysioSessions({ status: filter, search, page: i + 1, perPage, refresh: true }, ctl.signal))).then(
      (all) => {
        // Show more landed in between: its page stays, the next refresh reads them all.
        if (shown.current.key !== key || shown.current.pages !== pages) return
        setData({ key, pages: all.map((r) => r.data), total: all[0]?.meta.total ?? 0 })
      },
      () => {
        // A failed refresh keeps what is on screen; the next one tries again.
      }
    )
    return () => ctl.abort()
    // The refresh runs on each tick only; a new view loads its own first page above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick])

  /* ---- keep current: every 20 s while visible, and when the window or tab comes back ---- */
  React.useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    let id: number | undefined
    const start = () => {
      if (id === undefined) id = window.setInterval(bump, REFRESH_MS)
    }
    const stop = () => {
      if (id !== undefined) window.clearInterval(id)
      id = undefined
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        bump()
        start()
      } else stop()
    }
    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("focus", onVisible)
    }
  }, [])

  const showMore = React.useCallback(() => {
    if (!data || perPage === null || loadingMore || data.key !== key) return
    const next = data.pages.length + 1
    setLoadingMore(true)
    listPhysioSessions({ status: filter, search, page: next, perPage }).then(
      (res) => {
        setLoadingMore(false)
        setData((d) => {
          if (!d || d.key !== key) return d
          shown.current = { key, pages: next }
          return { key, pages: [...d.pages, res.data], total: res.meta.total }
        })
      },
      () => setLoadingMore(false)
    )
  }, [data, perPage, loadingMore, key, filter, search])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const refresh = React.useCallback(() => setTick((n) => n + 1), [])

  const applySession = React.useCallback((session: ApiPhysioSession) => {
    setData((d) => (d ? { ...d, pages: d.pages.map((p) => p.map((o) => (o.no === session.no ? session : o))) } : d))
    setTick((n) => n + 1)
  }, [])

  // A session that moved between two pages while they were read is shown once.
  const rows = React.useMemo(() => (data ? [...new Map(data.pages.flat().map((o) => [o.no, o])).values()] : []), [data])
  const current = data?.key === key
  return {
    summary,
    summaryFailed,
    rows,
    total: data?.total ?? 0,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !!data && !current && failed !== key,
    loadingMore,
    hasMore: current && (data?.pages.flat().length ?? 0) < (data?.total ?? 0),
    showMore,
    reload,
    refresh,
    now,
    applySession,
  }
}
