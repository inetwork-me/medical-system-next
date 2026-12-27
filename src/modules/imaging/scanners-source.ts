"use client"

import * as React from "react"

import { getImagingScannerBoard, type ApiImagingScannerBoard } from "@/lib/api"

/** Data of Imaging · Scanners on the real API: one call for the whole page, again every 20 seconds while the tab is visible. */

const REFRESH_MS = 20_000
const PAGE = 20
/** The most rows the server gives in one call (also the printed list). */
const MOST = 200

export type ScannersSource = {
  board: ApiImagingScannerBoard | null
  failed: boolean
  hasMore: boolean
  loadingMore: boolean
  showMore: () => void
  /** Try again after a failed first read. */
  reload: () => void
  refresh: () => void
  /** The clock the waits count from (moves with each refresh). */
  now: number
}

/** The board with the whole queue, for the printed list. */
export async function wholeBoard(): Promise<{ board: ApiImagingScannerBoard; now: number }> {
  const { data } = await getImagingScannerBoard({ perPage: MOST, refresh: true })
  return { board: data, now: Date.now() }
}

/** "Show more" and the refresh ask for the same call with more rows, so the page never holds two halves of a moving queue. */
export function useScannerBoard(): ScannersSource {
  const [loaded, setLoaded] = React.useState<{ size: number; board: ApiImagingScannerBoard } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [size, setSize] = React.useState(PAGE)
  const [tick, setTick] = React.useState(0)
  const [now, setNow] = React.useState(() => Date.now())
  // Only the first read that lands is a look at the page; every later one is a refresh.
  const opened = React.useRef(false)

  React.useEffect(() => {
    const ctl = new AbortController()
    getImagingScannerBoard({ perPage: size, refresh: opened.current }, ctl.signal).then(
      ({ data }) => {
        opened.current = true
        setLoaded({ size, board: data })
        setFailed(false)
        setNow(Date.now())
      },
      () => {
        // A failed refresh keeps what is on screen; the next one tries again.
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [size, tick])

  React.useEffect(() => {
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
  }, [])

  const refresh = React.useCallback(() => setTick((n) => n + 1), [])
  const reload = React.useCallback(() => {
    setFailed(false)
    setTick((n) => n + 1)
  }, [])
  const showMore = React.useCallback(() => setSize((n) => Math.min(MOST, n + PAGE)), [])

  const board = loaded?.board ?? null
  return {
    board,
    failed: failed && !board,
    hasMore: !!board && board.queue.rows.length < board.queue.total && size < MOST,
    loadingMore: !!loaded && loaded.size !== size && !failed,
    showMore,
    reload,
    refresh,
    now,
  }
}
