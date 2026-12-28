"use client"

import * as React from "react"

import { listHomecareHistory, type ApiHomecareHistory, type ApiHomecareHistoryCounts, type ApiHomecareHistoryRow } from "@/lib/api"

/**
 * Page 1 of a filter with its counts, then "Show more" adds the next page. A new filter starts at page 1 again and cancels the older request; the
 * ambulances of the filter stay on the screen meanwhile. `stop` keeps the last rows and asks nothing (a range that is too long).
 */
export function useHistory(unit: number | null, from: string | null, to: string | null, stop: boolean) {
  const [rows, setRows] = React.useState<ApiHomecareHistoryRow[]>([])
  const [counts, setCounts] = React.useState<ApiHomecareHistoryCounts | null>(null)
  const [last, setLast] = React.useState<ApiHomecareHistory["meta"] | null>(null)
  const [shown, setShown] = React.useState<{ key: string; ok: boolean } | null>(null)
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)
  const key = `${unit}|${from}|${to}|${tick}`

  React.useEffect(() => {
    if (stop) return
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    listHomecareHistory({ unit, from, to }, 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows(res.data)
        setLast(res.meta)
        setCounts({ total: res.meta.total ?? res.data.length, on_time_percent: res.meta.on_time_percent ?? null, units: res.meta.units ?? [] })
        setMore("idle")
        setShown({ key, ok: true })
      },
      () => {
        if (!c.signal.aborted) setShown({ key, ok: false })
      }
    )
    return () => {
      ctl.current?.abort()
      c.abort()
    }
  }, [unit, from, to, stop, key])

  const showMore = () => {
    if (more === "loading" || !last?.more) return
    const c = new AbortController()
    ctl.current = c
    setMore("loading")
    listHomecareHistory({ unit, from: last.from, to: last.to }, last.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => {
          const have = new Set(old.map((r) => r.number))
          return [...old, ...res.data.filter((r) => !have.has(r.number))]
        })
        setLast(res.meta)
        setMore("idle")
      },
      () => {
        if (!c.signal.aborted) setMore("failed")
      }
    )
  }
  const phase: "loading" | "ready" | "error" = stop && counts ? "ready" : shown?.key !== key ? "loading" : shown.ok ? "ready" : "error"
  return { rows, counts, hasMore: !!last?.more, phase, more, showMore, reload: () => setTick((n) => n + 1) }
}
