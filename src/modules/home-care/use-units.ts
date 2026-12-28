"use client"

import * as React from "react"

import { listHomecareUnits, type ApiHomecareUnit, type ApiHomecareUnitFilter, type ApiHomecareUnitList } from "@/lib/api"

/** Page 1 of the ambulances, then "Show more" adds the next page. A new filter or base loads page 1 again and cancels the older request. */
export function useUnits(filter: ApiHomecareUnitFilter, base: string | null) {
  const [rows, setRows] = React.useState<ApiHomecareUnit[]>([])
  const [meta, setMeta] = React.useState<ApiHomecareUnitList["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    listHomecareUnits({ filter, base }, 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows(res.data)
        setMeta(res.meta)
        setMore("idle")
        setPhase("ready")
      },
      () => {
        if (!c.signal.aborted) setPhase("error")
      }
    )
    return () => {
      ctl.current?.abort()
      c.abort()
    }
  }, [filter, base, tick])

  const showMore = () => {
    if (more === "loading" || !meta || meta.page >= meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore("loading")
    listHomecareUnits({ filter, base }, meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => {
          const have = new Set(old.map((r) => r.id))
          return [...old, ...res.data.filter((r) => !have.has(r.id))]
        })
        setMeta(res.meta)
        setMore("idle")
      },
      () => {
        if (!c.signal.aborted) setMore("failed")
      }
    )
  }

  /** The saved card in its place at once; the counts and the filter follow from the server. */
  const saved = (unit: ApiHomecareUnit) => {
    setRows((old) => old.map((r) => (r.id === unit.id ? unit : r)))
    setTick((n) => n + 1)
  }
  const reload = () => {
    setPhase((p) => (p === "error" ? "loading" : p))
    setTick((n) => n + 1)
  }
  return { rows, meta, phase, more, showMore, saved, reload }
}
