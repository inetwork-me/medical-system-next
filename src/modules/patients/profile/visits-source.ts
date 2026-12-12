"use client"

import * as React from "react"

import { listPatientVisits, type ApiPatientVisitCounts, type ApiPatientVisitRow, type ApiPatientVisits, type ApiPatientVisitStatus } from "@/lib/api"

/**
 * The Visits tab on the real session (PAT-05): GET /api/patients/{id}/visits, one request per page, status chip or clinic. The
 * chip numbers and the clinics describe the whole file, so they stay on screen while a filter or a page reloads.
 */
export const VISITS_PER_PAGE = 10

type Meta = ApiPatientVisits["meta"]
type Got = { key: string; status: "ready" | "error"; rows: ApiPatientVisitRow[]; meta: Meta | null }

export type VisitsState = {
  status: "loading" | "error" | "ready"
  rows: ApiPatientVisitRow[]
  total: number
  lastPage: number
  counts: ApiPatientVisitCounts | null
  clinics: NonNullable<Meta["clinics"]>
  canViewRecord: boolean
  reload: () => void
}

export function usePatientVisits(id: string, view: { status: ApiPatientVisitStatus; clinic: number | null }, page: number): VisitsState {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const [base, setBase] = React.useState<{ id: string; counts: ApiPatientVisitCounts; clinics: NonNullable<Meta["clinics"]>; canViewRecord: boolean } | null>(null)
  const { status, clinic } = view
  const key = `${id}|${status}|${clinic}|${page}|${attempt}`

  React.useEffect(() => {
    const ctl = new AbortController()
    listPatientVisits(id, { status, clinic }, page, VISITS_PER_PAGE, ctl.signal).then(
      (res) => {
        setBase((b) => ({ id, counts: res.meta.counts, clinics: res.meta.clinics ?? (b?.id === id ? b.clinics : []), canViewRecord: res.meta.can_view_record }))
        setGot({ key, status: "ready", rows: res.data, meta: res.meta })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, status: "error", rows: [], meta: null })
      },
    )
    return () => ctl.abort()
  }, [id, status, clinic, page, key])

  const current = got?.key === key ? got : null
  const own = base?.id === id ? base : null
  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  return {
    status: current ? current.status : "loading",
    rows: current?.rows ?? [],
    total: current?.meta?.total ?? 0,
    lastPage: current?.meta?.last_page ?? 1,
    counts: own?.counts ?? null,
    clinics: own?.clinics ?? [],
    canViewRecord: own?.canViewRecord ?? false,
    reload,
  }
}
