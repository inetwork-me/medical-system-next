"use client"

import * as React from "react"

import { ApiError, getWaitingRoom, type ApiWaitingBoard } from "@/lib/api"

const REFRESH_MS = 30_000
/** How often the timers move between two reads. */
const TICK_MS = 10_000
/** A focus or visibility event this soon after a fetch is ignored. */
const QUIET_MS = 5_000

export type WaitingRoomState = {
  /** The last answer; it stays on screen when a refresh fails. */
  board: ApiWaitingBoard | null
  /** True when the last read failed. */
  failed: boolean
  /** The server's clock in epoch ms, so a wrong clinic PC clock never changes a timer. */
  now: number
  /** True while the full Done column was asked for and is not here yet. */
  loadingAll: boolean
  reload: () => void
}

/** The board of today: read on opening, every 30 seconds, when the tab comes back and after the user's own action (D180). */
export function useWaitingRoom(allDone: boolean): WaitingRoomState {
  const [answer, setAnswer] = React.useState<{ board: ApiWaitingBoard; all: boolean } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [now, setNow] = React.useState(0)
  const [tick, setTick] = React.useState(0)
  const lastFetch = React.useRef(0)
  /** True when the next read is the page's own refresh, not an opening or the user's action. */
  const byItself = React.useRef(false)
  /** Server clock minus the browser's clock. */
  const offset = React.useRef(0)

  const reload = React.useCallback(() => setTick((n) => n + 1), [])

  React.useEffect(() => {
    const ctl = new AbortController()
    lastFetch.current = Date.now()
    const refresh = byItself.current
    byItself.current = false
    getWaitingRoom(allDone, ctl.signal, refresh)
      .then((board) => {
        const server = Date.parse(board.meta.now)
        offset.current = server - Date.now()
        setNow(server)
        setAnswer({ board, all: allDone })
        setFailed(false)
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      })
    return () => ctl.abort()
  }, [allDone, tick])

  React.useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - lastFetch.current < QUIET_MS) return
      byItself.current = true
      reload()
    }
    const refresh = window.setInterval(again, REFRESH_MS)
    const clock = window.setInterval(() => setNow(Date.now() + offset.current), TICK_MS)
    document.addEventListener("visibilitychange", again)
    window.addEventListener("focus", again)
    return () => {
      window.clearInterval(refresh)
      window.clearInterval(clock)
      document.removeEventListener("visibilitychange", again)
      window.removeEventListener("focus", again)
    }
  }, [reload])

  return { board: answer?.board ?? null, failed, now, loadingAll: allDone && !failed && !answer?.all, reload }
}
