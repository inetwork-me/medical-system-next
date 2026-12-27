"use client"

import * as React from "react"

import { ApiError, getImagingReading, type ApiImagingReadingList } from "@/lib/api"

/** Data of Imaging · Reading on the real API: one call for the whole page, again every 30 seconds while the tab is visible. */

const REFRESH_MS = 30_000
const PAGE = 20
/** The most rows the server gives in one call. */
const MOST = 200

export type ReadingSource = {
  list: ApiImagingReadingList | null
  failed: boolean
  /** The server refused the reader. */
  refused: boolean
  hasMore: boolean
  loadingMore: boolean
  showMore: () => void
  /** Try again after a failed first read. */
  reload: () => void
  refresh: () => void
  /** The clock the waits count from (moves with each refresh). */
  now: number
}

/** "Show more" and the refresh ask for the same call with more rows, so the page never holds two halves of a moving list. */
export function useReadingList(on: boolean): ReadingSource {
  const [loaded, setLoaded] = React.useState<{ size: number; list: ApiImagingReadingList } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [refused, setRefused] = React.useState(false)
  const [size, setSize] = React.useState(PAGE)
  const [tick, setTick] = React.useState(0)
  const [now, setNow] = React.useState(() => Date.now())
  // Only the first read that lands is a look at the page; every later one is a refresh.
  const opened = React.useRef(false)

  React.useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    getImagingReading({ perPage: size, refresh: opened.current }, ctl.signal).then(
      ({ data }) => {
        opened.current = true
        setLoaded({ size, list: data })
        setFailed(false)
        setRefused(false)
        setNow(Date.now())
      },
      (e: unknown) => {
        if (ctl.signal.aborted) return
        // A failed refresh keeps what is on screen; the next one tries again.
        setFailed(true)
        setRefused(e instanceof ApiError && e.status === 403)
      }
    )
    return () => ctl.abort()
  }, [on, size, tick])

  React.useEffect(() => {
    if (!on) return
    const bump = () => setTick((n) => n + 1)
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
  }, [on])

  const refresh = React.useCallback(() => setTick((n) => n + 1), [])
  const reload = React.useCallback(() => {
    setFailed(false)
    setTick((n) => n + 1)
  }, [])
  const showMore = React.useCallback(() => setSize((n) => Math.min(MOST, n + PAGE)), [])

  const list = loaded?.list ?? null
  return {
    list,
    failed: failed && !list,
    refused,
    hasMore: !!list && list.rows.length < list.total && size < MOST,
    loadingMore: !!loaded && loaded.size !== size && !failed,
    showMore,
    reload,
    refresh,
    now,
  }
}
