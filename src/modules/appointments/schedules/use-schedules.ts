"use client"

import * as React from "react"

import { ApiError, getSchedules, type ApiSchedulesPage } from "@/lib/api"

/**
 * The Doctor schedules page on the API: one request for every doctor, the week's hours, time off and today's load. `reload` reads it
 * again after the person's own change (a saved or taken-back time off); the answer stays on screen while it loads.
 */
export function useSchedules() {
  const [page, setPage] = React.useState<ApiSchedulesPage | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    getSchedules(ctl.signal).then(
      (res) => {
        setPage(res)
        setFailed(false)
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [tick])

  const reload = React.useCallback(() => {
    setFailed(false)
    setTick((n) => n + 1)
  }, [])
  return { page, failed, reload }
}
