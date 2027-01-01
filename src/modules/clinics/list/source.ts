"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { exportClinics, getClinicsSummary, listClinics, onSessionEnded, type ApiClinicRow, type ClinicsSummary } from "@/lib/api"
import { ICON_NAMES, type IconName } from "@/components/ds/icon"
import { useAuthMode, useSessionUser } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { saveBlob, stamp } from "@/lib/export/files"
import { staffLabelOf, type StaffLabel } from "@/lib/data/nabdi-specialties"
import type { Bi } from "@/lib/mock/bi"
import { CHECKLIST, checklistOf, clinicKpis, isSettingUp, staffLabel, type Clinic, type ClinicKind, type ClinicStatus, type TileTone, type VisitType } from "../data"
import { useClinics } from "../store"

export type Chip = "all" | ClinicStatus

/** One clinic card as the list shows it. A figure that has no source yet is null and the card says so (D49). */
export type CardClinic = {
  key: string
  name: Bi
  icon: IconName
  tone: TileTone
  floor: number | null
  wing: string
  branch: Bi
  status: ClinicStatus
  closesAt: string | null
  /** Real session: false while the clinic is closed (its hours, a closure, or no hours yet). The sample clinics have none. */
  openNow?: boolean
  pausedUntil: string | null
  pauseNote: Bi | null
  /** "Setting up · n of 5 done" (a new clinic whose checklist is open); null once done and on the real session (no checklist yet). */
  setup: { done: number; total: number } | null
  head: { initials: string; name: Bi } | null
  today: { seen: number; booked: number; waiting: number; avgWait: number } | null
  doctorCount: number | null
  roomCount: number | null
  /** The clinic's own page runs on the real session (CLN-03), so the card links to it. */
  linked: boolean
  /** v13.2: Home care has its own card figures. On the real session a Home healthcare clinic has them without numbers until home visits are built (D106). */
  kind: ClinicKind
  visitTypes: VisitType[]
  /** Opening hours of the sample clinics (the badge says "Open 24 hours" or "visits 8 AM-8 PM" from them); the API row has none. */
  hours?: Clinic["hours"]
  /** v15.2: Doctors, Therapists, Dietitians or Practitioners, from the clinic's Nabdi specialty. */
  staff: StaffLabel
}

export type Kpis = {
  clinics: number
  open: number
  /** Figures with no source yet are null. */
  onDuty: number | null
  doctors: number | null
  seen: number | null
  seenDelta: number | null
  avgWait: number | null
  longest: { name: Bi; avgWait: number } | null
}

const TONES: TileTone[] = ["info", "accent", "success", "destructive", "warning", "muted"]

/** The icon and tone are free text in the API; anything unknown falls back to the default tile. */
const toIcon = (v: string): IconName => ((ICON_NAMES as string[]).includes(v) ? (v as IconName) : "hospital")
const toTone = (v: string): TileTone => ((TONES as string[]).includes(v) ? (v as TileTone) : "info")

/** The Nabdi specialty of a Home care clinic (Home healthcare). */
const HOME_CARE = "HHC"

const toCard = (r: ApiClinicRow): CardClinic => ({
  key: String(r.id),
  name: { en: r.name_en, ar: r.name_ar },
  icon: toIcon(r.icon),
  tone: toTone(r.tone),
  floor: r.floor,
  wing: r.wing ?? "",
  branch: { en: r.branch.name_en, ar: r.branch.name_ar },
  status: r.status,
  closesAt: r.closes_at,
  openNow: r.open_now,
  pausedUntil: r.paused_until,
  pauseNote: r.pause_note ? { en: r.pause_note, ar: r.pause_note } : null,
  setup: null,
  head: r.head ? { initials: r.head.initials, name: { en: r.head.name_en, ar: r.head.name_ar } } : null,
  // The four boxes of the Home care card: done / all today, on the way, left today (HOM-06).
  today: r.home
    ? { seen: r.home.done, booked: r.home.today, waiting: r.home.on_the_way, avgWait: r.home.left }
    : r.today && r.specialty?.code !== HOME_CARE
      ? { seen: r.today.seen, booked: r.today.booked, waiting: r.today.waiting, avgWait: r.today.avg_wait }
      : null,
  doctorCount: r.home ? r.home.staff : r.doctors,
  roomCount: r.rooms,
  linked: true,
  kind: r.specialty?.code === HOME_CARE ? "homecare" : "clinic",
  visitTypes: ["inPerson"],
  staff: staffLabelOf(r.specialty?.code),
})

const fromMock = (c: Clinic): CardClinic => ({
  key: c.key,
  name: c.name,
  icon: c.icon,
  tone: c.tone,
  floor: c.floor || null,
  wing: c.wing,
  branch: c.branch,
  status: c.status,
  closesAt: c.closesAt,
  pausedUntil: c.pausedUntil ?? null,
  pauseNote: c.pauseNote ?? null,
  setup: isSettingUp(c) ? { done: Object.values(checklistOf(c)).filter(Boolean).length, total: CHECKLIST.length } : null,
  head: { initials: c.headInitials, name: c.head },
  today: c.today,
  doctorCount: c.doctorCount,
  roomCount: c.roomCount,
  linked: true,
  kind: c.kind,
  visitTypes: c.visitTypes,
  hours: c.hours,
  staff: staffLabel(c),
})

/* ---------------------------------------------------------------- the KPI figures (one request, shared by the tabs and the page) */

type SummaryState = { data: ClinicsSummary | null; failed: boolean; at: number }
let summary: SummaryState = { data: null, failed: false, at: 0 }
let inflight: Promise<void> | null = null
const watchers = new Set<() => void>()
/** A figure read this recently is not asked for again (the tabs and the page share it). */
const FRESH_MS = 15_000

const publish = (next: SummaryState) => {
  summary = next
  for (const w of watchers) w()
}

function loadSummary(force = false) {
  if (inflight) return inflight
  if (!force && summary.data && Date.now() - summary.at < FRESH_MS) return Promise.resolve()
  inflight = getClinicsSummary()
    .then(
      (res) => publish({ data: res.data, failed: false, at: Date.now() }),
      // The last figures stay on screen when a refresh fails.
      () => publish({ ...summary, failed: true })
    )
    .finally(() => {
      inflight = null
    })
  return inflight
}

const subscribeSummary = (l: () => void) => {
  watchers.add(l)
  return () => {
    watchers.delete(l)
  }
}

/** The KPI figures of the real session. `null` while the first answer is on its way. */
export function useClinicsSummary(): { data: ClinicsSummary | null; failed: boolean; reload: () => void } {
  const live = useAuthMode() === "api"
  const snap = React.useSyncExternalStore(subscribeSummary, () => summary, () => summary)
  React.useEffect(() => {
    if (!live) return
    void loadSummary()
    return onSessionEnded(resetClinicsSummary)
  }, [live])
  const reload = React.useCallback(() => void loadSummary(true), [])
  return { data: snap.data, failed: snap.failed, reload }
}

/** Forget the figures (the session ended; the next one may be another tenant). */
const resetClinicsSummary = () => publish({ data: null, failed: false, at: 0 })

/* ---------------------------------------------------------------- the list */

export type ClinicsSource = {
  /** True on the real session. */
  live: boolean
  cards: CardClinic[]
  /** Clinics that match the search and the chip. */
  total: number
  /** The chip counts; they follow the search. */
  counts: Record<Chip, number> | null
  kpi: Kpis | null
  /** The branch the Branch dropdown shows. */
  branch: Bi
  state: "loading" | "error" | "ready"
  /** A new search or chip is on its way; the old cards stay on screen until it lands. */
  busy: boolean
  reload: () => void
}

/** Debounce of the search box before it asks the API. */
const SEARCH_WAIT = 100

type Loaded = { key: string; rows: ApiClinicRow[]; total: number; counts: Record<Chip, number> }

const holds = (name: string) => holdsPermission(name)
const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holds(name), () => false)

/**
 * The clinics on the page. On the real session (`api`) one GET fills the cards (page 1, the server pages at 50) with the chip
 * counts, and one GET fills the KPI cards; a new search or chip is one more GET (search waits 100 ms and the request before it is
 * dropped). In the sample build (`mock`) everything comes from the Clinics store as before.
 */
export function useClinicsSource(query: string, chip: Chip): ClinicsSource {
  const live = useAuthMode() === "api"
  const session = useSessionUser()
  const mockClinics = useClinics()
  const { data: sum, reload: reloadSummary } = useClinicsSummary()

  /* ---- sample build ---- */
  const mock = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const searched = mockClinics.filter(
      (c) => !q || [c.name, c.specialty, c.head, ...c.doctors.map((d) => d.name)].some((v) => v.en.toLowerCase().includes(q) || v.ar.includes(query.trim()))
    )
    const rows = searched.filter((c) => chip === "all" || c.status === chip)
    const counts: Record<Chip, number> = {
      all: searched.length,
      open: searched.filter((x) => x.status === "open").length,
      busy: searched.filter((x) => x.status === "busy").length,
      paused: searched.filter((x) => x.status === "paused").length,
    }
    return { rows, counts, kpi: clinicKpis(mockClinics) }
  }, [mockClinics, query, chip])

  /* ---- real session ---- */
  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (!live || query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const key = `${chip}|${dq.trim()}|${attempt}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listClinics({ search: dq, status: chip === "all" ? null : chip }, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ key, rows: res.data, total: res.meta.total, counts: res.meta.counts })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(key)
      }
    )
    return () => ctl.abort()
  }, [live, chip, dq, key])

  const apiCards = React.useMemo(() => (data ? data.rows.map(toCard) : []), [data])
  const mockCards = React.useMemo(() => mock.rows.map(fromMock), [mock.rows])

  const reload = React.useCallback(() => {
    setAttempt((n) => n + 1)
    reloadSummary()
  }, [reloadSummary])

  if (!live) {
    return {
      live,
      cards: mockCards,
      total: mock.rows.length,
      counts: mock.counts,
      kpi: mock.kpi && {
        clinics: mock.kpi.clinics,
        open: mock.kpi.open,
        onDuty: mock.kpi.onDuty,
        doctors: mock.kpi.doctors,
        seen: mock.kpi.seen,
        seenDelta: mock.kpi.seenDelta,
        avgWait: mock.kpi.avgWait,
        longest: mock.kpi.longest ? { name: mock.kpi.longest.name, avgWait: mock.kpi.longest.today.avgWait } : null,
      },
      branch: session.branch,
      state: "ready",
      busy: false,
      reload,
    }
  }

  return {
    live,
    cards: apiCards,
    total: data?.total ?? 0,
    counts: data?.counts ?? null,
    kpi: sum && {
      clinics: sum.clinics,
      open: sum.open,
      onDuty: sum.doctors_on_duty,
      doctors: sum.doctors,
      seen: sum.patients_today,
      seenDelta: sum.patients_change_pct,
      avgWait: sum.avg_wait_min,
      longest: null,
    },
    branch: session.branch,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !!data && data.key !== key && failed !== key,
    reload,
  }
}

/**
 * The page's Export and Add clinic buttons. On the real session the buttons need `clinics.export` (or `.own`) and `clinics.create`
 * (or `.own`), and the API makes the file for the filtered list in the page's language; in the sample build the page makes it
 * from the sample list. Add clinic opens the new-clinic page (CLN-02) on both sessions.
 */
export function useClinicActions(query: string, chip: Chip): { live: boolean; canExport: boolean; canCreate: boolean; exportXlsx: () => Promise<boolean> } {
  const live = useAuthMode() === "api"
  const locale = useLocale()
  const exp = useHolds("clinics.export")
  const expOwn = useHolds("clinics.export.own")
  const create = useHolds("clinics.create")
  const createOwn = useHolds("clinics.create.own")
  const exportXlsx = React.useCallback(async (): Promise<boolean> => {
    try {
      const blob = await exportClinics({ search: query, status: chip === "all" ? null : chip }, locale === "ar" ? "ar" : "en")
      saveBlob(blob, `clinics-${stamp()}.xlsx`)
      return true
    } catch {
      return false
    }
  }, [query, chip, locale])
  return { live, canExport: exp || expOwn, canCreate: create || createOwn, exportXlsx }
}
