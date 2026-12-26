"use client"

import * as React from "react"

import { listImagingExams, type ApiImagingExam, type ApiImagingExamList, type ApiImagingTypeFilter } from "@/lib/api"

/** Wait after the last key before the search asks the API. */
const SEARCH_WAIT = 100

/**
 * Page 1 of the exam catalog, then "Show more" appends the next page without repeats. A new search or type loads page 1 again; a newer request
 * cancels the older one, so a slow answer never overwrites a fresh one.
 */
export function useExams(search: string, type: ApiImagingTypeFilter | null) {
  const [rows, setRows] = React.useState<ApiImagingExam[]>([])
  const [meta, setMeta] = React.useState<ApiImagingExamList["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    const timer = window.setTimeout(
      () => {
        setMore(false)
        setMoreFailed(false)
        setPhase((p) => (p === "ready" ? p : "loading"))
        listImagingExams({ search, type }, 1, c.signal).then(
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
      },
      search ? SEARCH_WAIT : 0
    )
    return () => {
      window.clearTimeout(timer)
      ctl.current?.abort()
      c.abort()
    }
  }, [search, type, tick])

  const showMore = () => {
    if (more || !meta || meta.page >= meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore(true)
    setMoreFailed(false)
    listImagingExams({ search, type }, meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => {
          const have = new Set(old.map((r) => r.code))
          return [...old, ...res.data.filter((r) => !have.has(r.code))]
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

  /** Put a saved row back in its place. */
  const replace = (row: ApiImagingExam) => setRows((old) => old.map((r) => (r.code === row.code ? row : r)))

  return { rows, meta, phase, more, moreFailed, showMore, replace, reload: () => setTick((n) => n + 1) }
}
