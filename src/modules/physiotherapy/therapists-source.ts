"use client"

import * as React from "react"

import { getPhysioTherapists, type ApiPhysioTherapistBoard } from "@/lib/api"

/** Data of the Therapists page on the real API: one call for the whole page, asked again every 20 seconds while the tab is visible. */

const REFRESH_MS = 20_000
/** Lines of the waiting room and of Needs attention at first, and added by each Show more. */
const STEP = 20
/** The most lines the server gives (used for the printed list). */
const MAX = 10_000

const FIRST = { waiting: STEP, attention: STEP }
export type TherapistList = keyof typeof FIRST

const aborted = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

export type TherapistsSource = {
  board: ApiPhysioTherapistBoard | null
  failed: boolean
  /** The list whose next lines are on their way. */
  loadingMore: TherapistList | null
  showMore: (list: TherapistList) => void
  reload: () => void
  /** Ask again for the lines shown (after a call or a started session). */
  refresh: () => void
  /** The clock the waits count from (moves with each refresh). */
  now: number
}

/** The whole waiting room and the therapists, for the printed list. */
export const wholeBoard = async (): Promise<ApiPhysioTherapistBoard> => (await getPhysioTherapists({ waiting: MAX, attention: 1, refresh: true })).data

export function usePhysioTherapists(): TherapistsSource {
  const [board, setBoard] = React.useState<ApiPhysioTherapistBoard | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [open, setOpen] = React.useState(FIRST)
  const [loadingMore, setLoadingMore] = React.useState<TherapistList | null>(null)
  const [tick, setTick] = React.useState(0)
  const [now, setNow] = React.useState(() => Date.now())
  /** The lines the board on screen was asked with; null until the first answer. */
  const shown = React.useRef<typeof FIRST | null>(null)

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioTherapists({ ...open, refresh: shown.current !== null }, ctl.signal).then(
      (res) => {
        shown.current = open
        setBoard(res.data)
        setFailed(false)
        setLoadingMore(null)
        setNow(Date.now())
      },
      (e) => {
        if (aborted(e)) return
        setLoadingMore(null)
        // A failed refresh keeps what is on screen; the next one tries again.
        if (shown.current === null) setFailed(true)
        else setOpen(shown.current)
      }
    )
    return () => ctl.abort()
  }, [open, tick])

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

  const showMore = React.useCallback((list: TherapistList) => {
    setLoadingMore(list)
    setOpen((o) => ({ ...o, [list]: Math.min(MAX, o[list] + STEP) }))
  }, [])
  const refresh = React.useCallback(() => setTick((n) => n + 1), [])
  const reload = React.useCallback(() => {
    setFailed(false)
    setTick((n) => n + 1)
  }, [])

  return { board, failed, loadingMore, showMore, reload, refresh, now }
}
