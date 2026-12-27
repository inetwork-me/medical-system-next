"use client"

import * as React from "react"

import {
  findHomecareRequestPatients,
  getHomecareRequestLookups,
  listHomecareRequests,
  listHomecareRequestsLater,
  type ApiHomecareRequest,
  type ApiHomecareRequestFilter,
  type ApiHomecareRequestLookups,
  type ApiHomecareRequestPatient,
} from "@/lib/api"

type Page<M> = { data: ApiHomecareRequest[]; meta: M & { page: number; last_page: number } }

/** Page 1 of a list, then "Show more" adds the next page. A new `load` or a reload starts at page 1 again and cancels the older request. */
function usePages<M>(load: (page: number, signal: AbortSignal) => Promise<Page<M>>) {
  const [rows, setRows] = React.useState<ApiHomecareRequest[]>([])
  const [meta, setMeta] = React.useState<Page<M>["meta"] | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [more, setMore] = React.useState<"idle" | "loading" | "failed">("idle")
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)

  React.useEffect(() => {
    const c = new AbortController()
    ctl.current?.abort()
    ctl.current = c
    load(1, c.signal).then(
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
  }, [load, tick])

  const showMore = () => {
    if (more === "loading" || !meta || meta.page >= meta.last_page) return
    const c = new AbortController()
    ctl.current = c
    setMore("loading")
    load(meta.page + 1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setRows((old) => {
          const have = new Set(old.map((r) => r.number))
          return [...old, ...res.data.filter((r) => !have.has(r.number))]
        })
        setMeta(res.meta)
        setMore("idle")
      },
      () => {
        if (!c.signal.aborted) setMore("failed")
      }
    )
  }
  const reload = React.useCallback(() => {
    setPhase((p) => (p === "error" ? "loading" : p))
    setTick((n) => n + 1)
  }, [])
  /** The saved row in its place at once; counts, order and cards follow from the server. */
  const put = (row: ApiHomecareRequest) => setRows((old) => old.map((r) => (r.number === row.number ? { ...row, suggested: row.suggested ?? r.suggested } : r)))
  return { rows, meta, phase, more, showMore, reload, put }
}

export function useRequests(filter: ApiHomecareRequestFilter) {
  return usePages(React.useCallback((page: number, signal: AbortSignal) => listHomecareRequests(filter, page, signal), [filter]))
}
export const useLater = () => usePages(listHomecareRequestsLater)

export type Lookups = { state: "loading" | "ready" | "error"; res: ApiHomecareRequestLookups | null; retry: () => void }

/** The home services and the hours of the clinic: loaded when the first window needs them, then kept while the page is open. */
export function useLookups(wanted: boolean): Lookups {
  const [res, setRes] = React.useState<ApiHomecareRequestLookups | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const load = wanted && res === null
  React.useEffect(() => {
    if (!load) return
    const c = new AbortController()
    getHomecareRequestLookups(c.signal).then(
      (r) => {
        if (!c.signal.aborted) setRes(r)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [load, tick])
  return {
    state: res ? "ready" : failed ? "error" : "loading",
    res,
    retry: () => {
      setFailed(false)
      setTick((n) => n + 1)
    },
  }
}

/** Patients for the typed text, searched on the server a moment after the last key. */
export function usePatientSearch(text: string) {
  const q = text.trim()
  const [found, setFound] = React.useState<{ q: string; rows: ApiHomecareRequestPatient[]; failed: boolean }>({ q: "", rows: [], failed: false })
  React.useEffect(() => {
    if (q.length < 2) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      findHomecareRequestPatients(q, c.signal).then(
        (res) => {
          if (!c.signal.aborted) setFound({ q, rows: res.data, failed: false })
        },
        () => {
          if (!c.signal.aborted) setFound({ q, rows: [], failed: true })
        }
      )
    }, 200)
    return () => {
      window.clearTimeout(timer)
      c.abort()
    }
  }, [q])
  const state = q.length < 2 ? "hint" : found.q !== q ? "searching" : found.failed ? "failed" : "ready"
  return { state, rows: q.length < 2 ? [] : found.rows } as const
}
