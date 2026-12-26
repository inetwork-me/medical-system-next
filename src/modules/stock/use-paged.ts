"use client"

import * as React from "react"

type Paged<T> = { data: T[]; meta: { page: number; last_page: number; total: number } }

/**
 * Page 1 of a stock list, then "Show more" appends the next page without repeats. `load` must be stable (useCallback): a new one loads page 1 again, after
 * `wait` ms (the search waits for the last key). A newer request cancels the older one, so a slow answer never overwrites a fresh one.
 */
export function usePaged<T extends { id: number }, R extends Paged<T>>(load: (page: number, signal: AbortSignal) => Promise<R>, wait: number) {
  const [rows, setRows] = React.useState<T[]>([])
  const [meta, setMeta] = React.useState<R["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(() => {
      setMore(false)
      setMoreFailed(false)
      setPhase((p) => (p === "ready" ? p : "loading"))
      load(1, c.signal).then(
        (res) => {
          if (c.signal.aborted) return
          setRows(res.data)
          setMeta(res.meta)
          setPhase("ready")
        },
        () => {
          if (!c.signal.aborted) setPhase("error")
        }
      )
    }, wait)
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [load, wait, tick])

  const showMore = () => {
    if (more || !meta || meta.page >= meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    load(meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => {
          const have = new Set(old.map((r) => r.id))
          return [...old, ...res.data.filter((r) => !have.has(r.id))]
        })
        setMeta(res.meta)
        setMore(false)
      },
      () => {
        if (c.signal.aborted) return
        setMore(false)
        setMoreFailed(true)
      }
    )
  }

  return { rows, meta, phase, more, moreFailed, showMore, reload: () => setTick((n) => n + 1) }
}
