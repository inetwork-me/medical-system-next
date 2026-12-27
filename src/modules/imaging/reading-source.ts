"use client"

import * as React from "react"

import { ApiError, getImagingReading, type ApiImagingReadingList } from "@/lib/api"

/** Data of Imaging · Reading on the real API: one call for the whole page, again every 60 seconds while the tab is visible. */

const REFRESH_MS = 60_000
const PAGE = 20
/** The most rows the server gives in one read. */
const MOST = 100

export type ReadingSource = {
  list: ApiImagingReadingList | null
  failed: boolean
  /** The server refused the reader. */
  refused: boolean
  hasMore: boolean
  /** The last Show more failed; the rows on the screen stay. */
  moreFailed: boolean
  loadingMore: boolean
  showMore: () => void
  /** Try again after a failed first read. */
  reload: () => void
  refresh: () => void
  /** The clock the waits count from (moves with each refresh). */
  now: number
}

/** The first `want` rows, in as many reads as they need. The counts and the banner are those of the last read. */
async function readFirst(want: number, refresh: boolean, signal: AbortSignal): Promise<ApiImagingReadingList> {
  let list: ApiImagingReadingList | null = null
  for (;;) {
    const have: number = list?.rows.length ?? 0
    const { data }: { data: ApiImagingReadingList } = await getImagingReading({ perPage: Math.min(MOST, want - have), cursor: list?.next_cursor ?? undefined, refresh: refresh || list !== null }, signal)
    list = join(list, data)
    if (list.rows.length >= want || data.next_cursor === null || data.rows.length === 0) return list
  }
}

/** The next rows under the ones on the screen; a row that moved meanwhile is not shown twice. */
function join(before: ApiImagingReadingList | null, next: ApiImagingReadingList): ApiImagingReadingList {
  if (!before) return next
  const has = new Set(before.rows.map((r) => r.no))
  return { ...next, rows: [...before.rows, ...next.rows.filter((r) => !has.has(r.no))] }
}

/**
 * "Show more" adds the next 20 rows after the last one. The refresh reads as many rows as the screen shows again from the top and puts them in place at once,
 * so the reader keeps the place in the list and a row that is done leaves it.
 */
export function useReadingList(on: boolean): ReadingSource {
  const [list, setList] = React.useState<ApiImagingReadingList | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [now, setNow] = React.useState(() => Date.now())
  const shown = React.useRef<ApiImagingReadingList | null>(null)
  const want = React.useRef(PAGE)
  const running = React.useRef<{ ctl: AbortController; full: boolean } | null>(null)

  /** `full` reads the rows from the top, else only the next ones. One read runs at a time: a newer one takes the work of the one it stops with it. */
  const run = React.useCallback((full: boolean) => {
    const last = running.current
    last?.ctl.abort()
    const ctl = new AbortController()
    const before = shown.current
    const cursor = before?.next_cursor
    const whole = full || !!last?.full || !before || !cursor
    running.current = { ctl, full: whole }
    const read = whole ? readFirst(want.current, before !== null, ctl.signal) : getImagingReading({ perPage: PAGE, cursor, refresh: true }, ctl.signal).then(({ data }) => join(before, data))
    read.then(
      (next) => {
        if (ctl.signal.aborted) return
        running.current = null
        shown.current = next
        want.current = Math.max(PAGE, next.rows.length)
        setList(next)
        setFailed(false)
        setRefused(false)
        setMore("idle")
        setNow(Date.now())
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        running.current = null
        want.current = Math.max(PAGE, before?.rows.length ?? 0)
        // A failed refresh keeps what is on screen; the next one tries again.
        setFailed(true)
        setRefused(e instanceof ApiError && e.status === 403)
        setMore((m) => (m === "loading" ? "failed" : m))
      }
    )
  }, [])

  React.useEffect(() => {
    if (!on) return
    run(true)
    return () => {
      running.current?.ctl.abort()
      running.current = null
    }
  }, [on, run])

  React.useEffect(() => {
    if (!on) return
    const bump = () => run(true)
    let id: number | undefined
    const stop = () => {
      if (id !== undefined) window.clearInterval(id)
      id = undefined
    }
    const start = () => {
      if (id === undefined) id = window.setInterval(bump, REFRESH_MS)
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        bump()
        start()
      } else stop()
    }
    if (document.visibilityState === "visible") start()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [on, run])

  const refresh = React.useCallback(() => run(true), [run])
  const reload = React.useCallback(() => {
    setFailed(false)
    run(true)
  }, [run])
  const showMore = React.useCallback(() => {
    want.current = (shown.current?.rows.length ?? 0) + PAGE
    setMore("loading")
    run(false)
  }, [run])

  return {
    list,
    failed: failed && !list,
    refused,
    hasMore: !!list?.next_cursor,
    moreFailed: more === "failed",
    loadingMore: more === "loading",
    showMore,
    reload,
    refresh,
    now,
  }
}
