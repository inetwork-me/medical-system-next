"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import {
  exportWorklist,
  getWorklistSummary,
  listWorklist,
  printWorklistLabels,
  type ApiWorklistFilter,
  type ApiWorklistOrder,
  type ApiWorklistSummary,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { saveBlob } from "@/lib/export/files"

/** Data of the Lab worklist on the real API: one summary call and one list call, refreshed every 20 seconds while the tab is visible. */

export type WorklistState = "loading" | "error" | "ready"

/** How often the page asks again while it is open and visible. */
const REFRESH_MS = 20_000
/** The search box waits this long after the last key. */
const SEARCH_WAIT = 150

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

/** Does the signed-in session hold this named permission? */
export const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

const RIYADH = "Asia/Riyadh"

/** "HH:MM" of an instant on the clinic's clock (Riyadh), Latin digits. */
export function riyadhTime(at: string | number | Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: RIYADH, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00"
  return `${get("hour")}:${get("minute")}`
}

/** Today's date (YYYY-MM-DD) on the clinic's clock. */
export const riyadhToday = (at: number = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at))

/** Whole minutes from an instant to `now` (never negative). */
export const minutesSince = (at: string, now: number) => Math.max(0, Math.floor((now - new Date(at).getTime()) / 60_000))

type Loaded = { key: string; pages: ApiWorklistOrder[][]; total: number }

export type WorklistSource = {
  summary: ApiWorklistSummary | null
  summaryFailed: boolean
  rows: ApiWorklistOrder[]
  total: number
  state: WorklistState
  /** A new filter or search is on its way; the old rows stay until it lands. */
  busy: boolean
  loadingMore: boolean
  hasMore: boolean
  showMore: () => void
  reload: () => void
  /** The clock the status lines count from (moves with each refresh). */
  now: number
  /** Take a changed order (after Collect) into the list and ask for fresh counts. */
  applyOrder: (order: ApiWorklistOrder) => void
}

/**
 * The worklist: the summary (KPIs and the five counts) and the pages of the list for one filter and search. "Show more" adds the
 * next server page under the rows. The refresh asks again for the summary and every page already shown, and keeps the filter,
 * the search and the scroll. `perPage` is null until the page knows its width (8 rows wide, 6 narrow).
 */
export function useWorklist(filter: ApiWorklistFilter, query: string, perPage: number | null): WorklistSource {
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
  const [summary, setSummary] = React.useState<ApiWorklistSummary | null>(null)
  const [summaryFailed, setSummaryFailed] = React.useState(false)
  React.useEffect(() => {
    const ctl = new AbortController()
    getWorklistSummary(undefined, ctl.signal).then(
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
    listWorklist({ status: filter, search, page: 1, perPage }, ctl.signal).then(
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
    Promise.all(Array.from({ length: pages }, (_, i) => listWorklist({ status: filter, search, page: i + 1, perPage, refresh: true }, ctl.signal))).then(
      (all) => {
        if (shown.current.key !== key) return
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
    listWorklist({ status: filter, search, page: next, perPage }).then(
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

  const applyOrder = React.useCallback((order: ApiWorklistOrder) => {
    setData((d) => (d ? { ...d, pages: d.pages.map((p) => p.map((o) => (o.no === order.no ? order : o))) } : d))
    setTick((n) => n + 1)
  }, [])

  const rows = React.useMemo(() => (data ? data.pages.flat() : []), [data])
  const current = data?.key === key
  return {
    summary,
    summaryFailed,
    rows,
    total: data?.total ?? 0,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !!data && !current && failed !== key,
    loadingMore,
    hasMore: rows.length < (data?.total ?? 0),
    showMore,
    reload,
    now,
    applyOrder,
  }
}

/** Export (all orders of the day, made by the server) and Print labels (one per tube still to collect). */
export function useWorklistActions() {
  const locale = useLocale()
  const exportHeld = useHolds("lab.orders.export")
  const printHeld = useHolds("lab.labels.print")

  const exportXlsx = React.useCallback(async (): Promise<string | null> => {
    try {
      const blob = await exportWorklist(locale === "ar" ? "ar" : "en")
      const file = `lab-worklist-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      return file
    } catch {
      return null
    }
  }, [locale])

  const printLabels = React.useCallback(async (): Promise<{ labels: number; printer: string } | null> => {
    try {
      return (await printWorklistLabels()).data
    } catch {
      return null
    }
  }, [])

  return { canExport: exportHeld, canPrint: printHeld, exportXlsx, printLabels }
}
