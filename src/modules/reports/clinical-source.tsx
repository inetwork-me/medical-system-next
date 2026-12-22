"use client"

import * as React from "react"

import { getReportsClinical, type ApiReportsClinical } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { ReportFilters } from "./data"

/**
 * The Clinical dashboard on the real session (REP-04): one GET fills the KPIs, the top diagnoses, lab turnaround and the quality
 * indicators with the Filters bar's values. A figure with no source yet is null and the screen says "Not available yet", never a
 * zero. In the sample build nothing here runs: the page reads the design's sample figures.
 */
const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

export type ClinicalData = {
  live: boolean
  state: "loading" | "error" | "ready"
  data: ApiReportsClinical | null
  reload: () => void
}

const SAMPLE: ClinicalData = { live: false, state: "ready", data: null, reload: () => {} }

/** Runs again when the filters change and keeps the last answer on screen meanwhile. */
export function useClinical(f: ReportFilters): ClinicalData {
  const live = useAuthMode() === "api"
  const allowed = useHolds("reports.operations.view")
  const enabled = live && allowed
  const [attempt, setAttempt] = React.useState(0)
  const key = JSON.stringify([f.from, f.to, f.period, f.compare, f.branch, f.clinic, f.doctor, f.payer, attempt])
  const [got, setGot] = React.useState<{ key: string; data: ApiReportsClinical } | { key: string; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getReportsClinical(f, ctl.signal).then(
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

  return React.useMemo<ClinicalData>(() => {
    if (!live) return SAMPLE
    if (got && got.key === key && "failed" in got) return { live, state: "error", data: null, reload }
    if (got && "data" in got) return { live, state: got.key === key ? "ready" : "loading", data: got.data, reload }
    return { live, state: "loading", data: null, reload }
  }, [live, got, key, reload])
}
