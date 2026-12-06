"use client"

import * as React from "react"

import { getPatientActivity, type ApiPatientActivity, type ApiPatientActivityPage, type PatientActivityFilter } from "@/lib/api"

/**
 * The Activity tab on the real session (PAT-11): GET /api/patients/{id}/activity, one request per page of entries. The chips'
 * numbers and the staff list come with every answer and describe the whole file, so they stay while a filter reloads.
 */
type Got = { key: string; status: "ready" | "error"; entries: ApiPatientActivity[]; page: number; total: number; hasMore: boolean }

export type ActivityState = {
  status: "loading" | "error" | "ready"
  entries: ApiPatientActivity[]
  total: number
  counts: ApiPatientActivityPage["counts"] | null
  staff: ApiPatientActivityPage["staff"]
  hasMore: boolean
  loadingMore: boolean
  moreFailed: boolean
  more: () => void
  reload: () => void
}

export function usePatientActivity(id: string, filter: PatientActivityFilter): ActivityState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const [base, setBase] = React.useState<{ id: string; counts: ApiPatientActivityPage["counts"]; staff: ApiPatientActivityPage["staff"] } | null>(null)
  const [more, setMore] = React.useState<{ key: string; state: "loading" | "failed" } | null>(null)
  const staff = filter.staff ?? null
  const kind = filter.kind ?? "all"
  const key = `${id}|${staff}|${kind}|${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    getPatientActivity(id, { staff, kind }, 1, ctl.signal).then(
      (res) => {
        setBase({ id, counts: res.counts, staff: res.staff })
        setGot({ key, status: "ready", entries: res.data, page: 1, total: res.meta.total, hasMore: res.meta.has_more })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, status: "error", entries: [], page: 1, total: 0, hasMore: false })
      },
    )
    return () => ctl.abort()
  }, [id, staff, kind, key])

  const current = got?.key === key ? got : null

  const loadMore = React.useCallback(() => {
    if (!current || !current.hasMore) return
    const next = current.page + 1
    setMore({ key, state: "loading" })
    getPatientActivity(id, { staff, kind }, next).then(
      (res) => {
        setGot((g) => (g && g.key === key ? { ...g, entries: [...g.entries, ...res.data], page: next, total: res.meta.total, hasMore: res.meta.has_more } : g))
        setMore(null)
      },
      () => setMore({ key, state: "failed" }),
    )
  }, [current, id, staff, kind, key])

  const reload = React.useCallback(() => {
    setGot(null)
    setMore(null)
    setAttempt((n) => n + 1)
  }, [])

  const own = base?.id === id ? base : null
  return {
    status: current ? current.status : "loading",
    entries: current?.entries ?? [],
    total: current?.total ?? 0,
    counts: own?.counts ?? null,
    staff: own?.staff ?? [],
    hasMore: current?.hasMore ?? false,
    loadingMore: more?.key === key && more.state === "loading",
    moreFailed: more?.key === key && more.state === "failed",
    more: loadMore,
    reload,
  }
}
