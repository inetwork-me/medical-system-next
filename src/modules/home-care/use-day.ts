"use client"

import * as React from "react"

import { ApiError, getHomecareDay, type ApiHomecareDay } from "@/lib/api"

/** The day of one ambulance, in one request. It is read again when the user comes back to the page; every step answers with the new day. */
export function useDay(unit: number | null) {
  const [day, setDay] = React.useState<ApiHomecareDay | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error" | "unknown">(unit === null ? "unknown" : "loading")
  const ctl = React.useRef<AbortController | null>(null)

  const read = React.useCallback(() => {
    if (unit === null) return
    ctl.current?.abort()
    const c = new AbortController()
    ctl.current = c
    getHomecareDay(unit, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setDay(res)
        setPhase("ready")
      },
      (e) => {
        if (c.signal.aborted) return
        // The page keeps what it shows when a later read fails.
        if (e instanceof ApiError && e.status === 404) setPhase("unknown")
        else setPhase((p) => (p === "ready" ? p : "error"))
      }
    )
  }, [unit])

  React.useEffect(() => {
    read()
    const back = () => {
      if (document.visibilityState === "visible") read()
    }
    document.addEventListener("visibilitychange", back)
    return () => {
      document.removeEventListener("visibilitychange", back)
      ctl.current?.abort()
    }
  }, [read])

  /** The day a step answered with. A read that is still on its way is older, so it is dropped. */
  const put = (next: ApiHomecareDay) => {
    ctl.current?.abort()
    setDay(next)
    setPhase("ready")
  }
  const retry = () => {
    setPhase("loading")
    read()
  }
  return { day, phase, put, read, retry }
}
