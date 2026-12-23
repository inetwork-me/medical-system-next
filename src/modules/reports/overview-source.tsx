"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { getReportsOverview, getReportsTabCounts, type ApiReportArea, type ApiReportFavourite, type ApiReportFigure, type ApiReportMeasure, type ApiReportsOverview, type ApiReportTabCounts } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import type { IconName } from "@/components/ds/icon"
import type { ChangeKind, MeasureId } from "./measures"
import { AREAS, OVERVIEW, type AreaId } from "./overview-data"

/**
 * The Overview's figures on the real session (REP-01): one GET fills the four headline cards and the four area cards, so the page is
 * one request. A figure the API has no source or no data for is null and the screen says "Not available yet", never a zero. In the
 * sample build the cards read the design's sample figures and nothing is requested.
 */
export type OvFigure = { measure: MeasureId; now: number | null; before: number | null; kind: ChangeKind; unit?: string }
export type OvArea = { id: AreaId; icon: Extract<IconName, "trend-up" | "money-recive" | "activity" | "people">; figures: OvFigure[]; days: (number | null)[] | null }

export type OverviewData = {
  live: boolean
  state: "loading" | "error" | "ready"
  visits: OvFigure | null
  revenue: OvFigure | null
  noShow: OvFigure | null
  claims: OvFigure | null
  collectedPct: number | null
  missedVisits: number | null
  /** SAR rejected; the claims have no source yet, so it is null on the real session. */
  rejectedAmount: number | null
  areas: OvArea[]
  /** The user's own latest stars (live only; the sample build lists the design's four). */
  favourites: ApiReportFavourite[]
  /** First day of the month the figures are compared with (live only). */
  compareFrom: string | null
  reload: () => void
}

const ICON: Record<AreaId, OvArea["icon"]> = { operations: "trend-up", finance: "money-recive", clinical: "activity", doctors: "people" }

const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

const SAMPLE: OverviewData = {
  live: false,
  state: "ready",
  visits: OVERVIEW.visits,
  revenue: OVERVIEW.revenue,
  noShow: OVERVIEW.noShow,
  claims: OVERVIEW.claimRejections,
  collectedPct: OVERVIEW.collectedPct,
  missedVisits: OVERVIEW.missedVisits,
  rejectedAmount: OVERVIEW.rejectedAmount,
  areas: AREAS,
  favourites: [],
  compareFrom: null,
  reload: () => {},
}

const figureOf = (m: ApiReportMeasure, f: ApiReportFigure | undefined): OvFigure | null =>
  f ? { measure: m, now: f.now, before: f.before, kind: f.kind, unit: m === "labTurnaround" ? "h" : undefined } : null

const areaOf = (a: ApiReportArea, figures: ApiReportsOverview["figures"]): OvArea => ({
  id: a.id,
  icon: ICON[a.id],
  figures: a.figures.map((m) => figureOf(m, figures[m])).filter((f): f is OvFigure => f !== null),
  days: a.series ? a.series.days.map((d) => d.value) : null,
})

const OverviewCtx = React.createContext<OverviewData>(SAMPLE)

export function useOverview(): OverviewData {
  return React.useContext(OverviewCtx)
}

/** Fetches the overview once for the cards below it (the real session), or hands them the sample figures. */
export function OverviewProvider({ children }: { children: React.ReactNode }) {
  const live = useAuthMode() === "api"
  const allowed = useHolds("reports.dashboard.view")
  const enabled = live && allowed
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; data: ApiReportsOverview } | { attempt: number; failed: true } | null>(null)

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getReportsOverview(ctl.signal).then(
      (res) => setGot({ attempt, data: res.data }),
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

  const value = React.useMemo<OverviewData>(() => {
    if (!live) return SAMPLE
    const base = { live, visits: null, revenue: null, noShow: null, claims: null, collectedPct: null, missedVisits: null, rejectedAmount: null, areas: [], favourites: [], compareFrom: null, reload }
    if (got && "failed" in got) return { ...base, state: "error" }
    if (!got || !("data" in got)) return { ...base, state: "loading" }
    const d = got.data
    return {
      ...base,
      state: "ready",
      visits: figureOf("visits", d.figures.visits),
      revenue: figureOf("revenue", d.figures.revenue),
      noShow: figureOf("noShowRate", d.figures.noShowRate),
      claims: figureOf("claimRejections", d.figures.claimRejections),
      collectedPct: d.collected_pct,
      missedVisits: d.missed_visits,
      areas: d.areas.map((a) => areaOf(a, d.figures)),
      favourites: d.favourites,
      compareFrom: d.period.compare_from,
    }
  }, [live, got, reload])

  return <OverviewCtx.Provider value={value}>{children}</OverviewCtx.Provider>
}

/** The name of the month the figures are compared with ("November" / "نوفمبر"). */
export function useCompareMonth(from: string | null): string | null {
  const locale = useLocale()
  if (!from) return null
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { month: "long", timeZone: "UTC" }).format(new Date(`${from}T12:00:00Z`))
}

/* ------------------------------------------------------------------ tab counts */

const COUNTS_SECONDS = 60
let counts: { at: number; value: ApiReportTabCounts } | null = null

const countReaders = new Set<() => void>()

/** A report or a schedule was added: the badges are asked again, on this page too. */
export function forgetTabCounts() {
  counts = null
  countReaders.forEach((read) => read())
}

/** The Library, Schedules and Official returns badges from the API; kept for a minute so changing tabs asks once. Null until it answers. */
export function useLiveTabCounts(enabled: boolean): ApiReportTabCounts | null {
  const [value, setValue] = React.useState<ApiReportTabCounts | null>(() => (counts && Date.now() - counts.at < COUNTS_SECONDS * 1000 ? counts.value : null))
  const [round, setRound] = React.useState(0)

  React.useEffect(() => {
    const read = () => setRound((n) => n + 1)
    countReaders.add(read)
    return () => void countReaders.delete(read)
  }, [])

  React.useEffect(() => {
    if (!enabled || (counts && Date.now() - counts.at < COUNTS_SECONDS * 1000)) return
    const ctl = new AbortController()
    getReportsTabCounts(ctl.signal).then(
      (res) => {
        counts = { at: Date.now(), value: res.data }
        setValue(res.data)
      },
      () => {}
    )
    return () => ctl.abort()
  }, [enabled, round])

  return enabled ? value : null
}
