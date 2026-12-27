"use client"

import * as React from "react"

import { getSamplesQueue, getSamplesRejected, getSamplesTracker, type ApiQueue, type ApiRejections, type ApiTracker } from "@/lib/api"

/** Data of the Lab samples page on the real API: three reads (queue, tracker, rejected), kept current every 15 seconds while the tab is visible. */

export type ReadState = "loading" | "error" | "ready"

const REFRESH_MS = 15_000
/** The tracker and the rejected list show the newest rows of the day; the screen has no pager. */
const PAGE_SIZE = 20

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

export type Read<T> = { data: T | null; state: ReadState }

/** One read: the first load (counted in the audit trail), then silent refreshes on each tick; a failed refresh keeps what is on screen. */
export function useRead<T>(load: (signal: AbortSignal, refresh: boolean) => Promise<T>, tick: number, attempt: number): Read<T> {
  const [data, setData] = React.useState<T | null>(null)
  const [failed, setFailed] = React.useState(false)
  const loaded = React.useRef(false)
  const fn = React.useRef(load)
  React.useEffect(() => {
    fn.current = load
  })

  React.useEffect(() => {
    const ctl = new AbortController()
    fn.current(ctl.signal, loaded.current).then(
      (res) => {
        loaded.current = true
        setData(res)
        setFailed(false)
      },
      (e) => {
        if (aborted(e)) return
        // A failed refresh keeps the rows; only a first load shows the error.
        if (!loaded.current) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [tick, attempt])

  return { data, state: data ? "ready" : failed ? "error" : "loading" }
}

export type SamplesSource = {
  queue: Read<ApiQueue>
  tracker: Read<ApiTracker>
  rejected: Read<ApiRejections>
  /** Read all three again now (after Call next, Collect, Receive, Reject). */
  refresh: () => void
  /** Try the reads that failed again. */
  retry: () => void
}

/** A counter that moves every `ms` while the tab is visible and when it comes back, and the call that moves it now. */
export function useVisibleTick(ms: number): [number, () => void] {
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    let id: number | undefined
    const start = () => {
      if (id === undefined) id = window.setInterval(bump, ms)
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
    return () => {
      stop()
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [ms])

  return [tick, React.useCallback(() => setTick((n) => n + 1), [])]
}

export function useSamples(): SamplesSource {
  const [tick, refresh] = useVisibleTick(REFRESH_MS)
  const [attempt, setAttempt] = React.useState(0)

  const queue = useRead((s) => getSamplesQueue(s), tick, attempt)
  const tracker = useRead((s, refresh) => getSamplesTracker({ page: 1, perPage: PAGE_SIZE, refresh }, s), tick, attempt)
  const rejected = useRead((s, refresh) => getSamplesRejected({ page: 1, perPage: PAGE_SIZE, refresh }, s), tick, attempt)

  const retry = React.useCallback(() => setAttempt((n) => n + 1), [])
  return { queue, tracker, rejected, refresh, retry }
}
