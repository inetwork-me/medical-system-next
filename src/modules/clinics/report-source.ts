"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { exportClinicReport, getClinicReport, type ApiClinicReportRow } from "@/lib/api"
import { saveBlob, stamp } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { Clinic } from "./data"

/**
 * The clinics report on the real session (CLN-11): one GET fills the chart and the table (the month to date, one row per clinic,
 * busiest first), and Export asks the API for the file in the page's language. A figure the API has no data for is null: the screen
 * shows a dash (wait, no-show) or "Not available yet" (utilisation, revenue). In the sample build the page reads the Clinics store
 * and nothing is requested.
 */
export type ReportRow = {
  key: string
  name: Bi
  short: Bi
  visits: number
  /** Percent, or null when the clinic has no opening hours yet. */
  utilisation: number | null
  /** Minutes; null (or 0) shows a dash. */
  wait: number | null
  /** Percent; null (or 0) shows a dash. */
  noShow: number | null
  /** SAR thousands; null without a Reports grant or a source. */
  revenue: number | null
}

export type ReportSource = {
  live: boolean
  state: "loading" | "error" | "ready"
  rows: ReportRow[]
  /** ISO days of the period, once the API has answered. */
  from: string | null
  to: string | null
  reload: () => void
  canExport: boolean
  exportXlsx: () => Promise<boolean>
}

const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

const fromApi = (r: ApiClinicReportRow): ReportRow => ({
  key: String(r.id),
  name: { en: r.name_en, ar: r.name_ar },
  short: { en: r.short_en, ar: r.short_ar },
  visits: r.visits,
  utilisation: r.utilisation_pct,
  wait: r.avg_wait_min,
  noShow: r.no_show_pct,
  revenue: r.revenue_k,
})

/** The sample clinic as a report row (today's wait, as the sample page showed it). */
export const rowFromClinic = (c: Clinic): ReportRow => ({
  key: c.key,
  name: c.name,
  short: c.short,
  visits: c.month.visits,
  utilisation: c.month.utilisation,
  wait: c.today.avgWait,
  noShow: c.month.noShow,
  revenue: c.month.revenue,
})

export function useLiveClinicReport(enabled: boolean): ReportSource {
  const locale = useLocale()
  const exp = useHolds("clinics.export")
  const expOwn = useHolds("clinics.export.own")
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; rows: ReportRow[]; from: string; to: string } | { attempt: number; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getClinicReport(ctl.signal).then(
      (res) => setGot({ attempt, rows: res.data.map(fromApi), from: res.meta.from, to: res.meta.to }),
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setGot({ attempt, failed: true })
      }
    )
    return () => ctl.abort()
  }, [enabled, attempt])

  const reload = React.useCallback(() => {
    setGot(null)
    setAttempt((n) => n + 1)
  }, [])

  const exportXlsx = React.useCallback(async () => {
    try {
      saveBlob(await exportClinicReport(locale === "ar" ? "ar" : "en"), `clinics-report-${stamp()}.xlsx`)
      return true
    } catch {
      return false
    }
  }, [locale])

  const ready = got && "rows" in got ? got : null
  return {
    live: enabled,
    state: got && "failed" in got ? "error" : ready ? "ready" : "loading",
    rows: ready?.rows ?? [],
    from: ready?.from ?? null,
    to: ready?.to ?? null,
    reload,
    canExport: exp || expOwn,
    exportXlsx,
  }
}
