"use client"

import * as React from "react"

import { getReportsFinance, type ApiReportsFinance } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { ReportFilters } from "./data"

/**
 * The Finance dashboard on the real session (REP-03): one GET with the Filters bar's values fills the KPIs, the month chart and
 * "who paid". A figure the API has no source for (the claims figures, which wait for the claims module) is null and the screen
 * says "Not available yet", never a zero. Nothing is asked without reports.finance.view (the page shows the lock card). In the
 * sample build nothing here runs: the page reads the design's sample figures.
 */
const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

export type FinanceData = {
  live: boolean
  state: "loading" | "error" | "ready"
  data: ApiReportsFinance | null
  reload: () => void
}

const SAMPLE: FinanceData = { live: false, state: "ready", data: null, reload: () => {} }

/** It runs again when the filters change and keeps the last answer on screen meanwhile. */
export function useFinance(f: ReportFilters): FinanceData {
  const live = useAuthMode() === "api"
  const allowed = useHolds("reports.finance.view")
  const enabled = live && allowed
  const [attempt, setAttempt] = React.useState(0)
  const key = JSON.stringify([f.from, f.to, f.period, f.compare, f.branch, f.clinic, f.doctor, f.payer, attempt])
  const [got, setGot] = React.useState<{ key: string; data: ApiReportsFinance } | { key: string; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getReportsFinance(f, ctl.signal).then(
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

  return React.useMemo<FinanceData>(() => {
    if (!live) return SAMPLE
    if (got && got.key === key && "failed" in got) return { live, state: "error", data: null, reload }
    if (got && "data" in got) return { live, state: got.key === key ? "ready" : "loading", data: got.data, reload }
    return { live, state: "loading", data: null, reload }
  }, [live, got, key, reload])
}
