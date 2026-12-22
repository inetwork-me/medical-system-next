"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { getReportsLookups, getReportsOperations, onSessionEnded, type ApiReportsLookups, type ApiReportsOperations } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { ReportFilters } from "./data"
import { LIVE_SCOPE, isLiveScope } from "./operations-range"

/**
 * The Operations dashboard on the real session (REP-02): the page reads the API with the Filters bar's values and the Filters
 * dialog reads its lists from the lookups. A figure the API has no data for is null and the screen says "Not available yet",
 * never a zero. In the sample build nothing here runs: the page reads the design's sample figures.
 */
const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

/* ------------------------------------------------------------------ lookups */

type LookupsSnap = { data: ApiReportsLookups | null; failed: boolean }
let lookups: LookupsSnap = { data: null, failed: false }
let loading = false
const listeners = new Set<() => void>()
const publish = (next: LookupsSnap) => {
  lookups = next
  for (const l of listeners) l()
}

function loadLookups() {
  if (loading || lookups.data) return
  loading = true
  getReportsLookups().then(
    (res) => {
      loading = false
      publish({ data: res.data, failed: false })
    },
    () => {
      loading = false
      publish({ data: null, failed: true })
    }
  )
}

/** The Filters dialog's lists (branches, clinics, doctors, payers), asked once and kept until the session ends. */
export function useReportsLookups(scope: string = LIVE_SCOPE): LookupsSnap & { live: boolean } {
  const live = useAuthMode() === "api" && isLiveScope(scope)
  const allowed = useHolds("reports.dashboard.view")
  const snap = React.useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => {
        listeners.delete(l)
      }
    },
    () => lookups,
    () => lookups
  )
  const enabled = live && allowed
  React.useEffect(() => {
    if (!enabled) return
    loadLookups()
    return onSessionEnded(() => {
      loading = false
      publish({ data: null, failed: false })
    })
  }, [enabled])
  return { ...snap, live }
}

/** A name from the lookups in the page's language. */
export function useLookupName() {
  const locale = useLocale()
  return (x: { name_en: string; name_ar: string }) => (locale === "ar" ? x.name_ar : x.name_en)
}

/* ------------------------------------------------------------------ the dashboard */

export type OperationsData = {
  live: boolean
  state: "loading" | "error" | "ready"
  data: ApiReportsOperations | null
  reload: () => void
}

const SAMPLE: OperationsData = {
  live: false,
  state: "ready",
  data: null,
  reload: () => {},
}

/** One GET fills the KPIs, the chart and the clinics table; it runs again when the filters change and keeps the last answer on screen meanwhile. */
export function useOperations(f: ReportFilters): OperationsData {
  const live = useAuthMode() === "api"
  const allowed = useHolds("reports.operations.view")
  const enabled = live && allowed
  const [attempt, setAttempt] = React.useState(0)
  const key = JSON.stringify([f.from, f.to, f.period, f.compare, f.branch, f.clinic, f.doctor, f.payer, attempt])
  const [got, setGot] = React.useState<{ key: string; data: ApiReportsOperations } | { key: string; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getReportsOperations(f, ctl.signal).then(
      (res) => setGot({ key, data: res.data }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ key, failed: true })
      }
    )
    return () => ctl.abort()
    // The key stands for every filter value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  return React.useMemo<OperationsData>(() => {
    if (!live) return SAMPLE
    if (got && got.key === key && "failed" in got) return { live, state: "error", data: null, reload }
    if (got && "data" in got)
      return {
        live,
        state: got.key === key ? "ready" : "loading",
        data: got.data,
        reload,
      }
    return { live, state: "loading", data: null, reload }
  }, [live, got, key, reload])
}

/* ------------------------------------------------------------------ pure helpers (tested) */

