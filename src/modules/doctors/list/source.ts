"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import {
  exportDoctors,
  getDoctorsSummary,
  listClinics,
  listDoctors,
  onSessionEnded,
  type ApiClinicRow,
  type ApiDoctorCounts,
  type ApiDoctorRow,
  type DoctorsSummary,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { saveBlob, stamp } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { useClinics } from "@/modules/clinics/store"
import { cardAlert, credStatus, daysUntil, dueCredentials, doctorKpis, isAway, isBlocked, isInClinic, staffIn, staffRoleOf, type CredentialType, type Doctor, type StaffRole, type DoctorStatus } from "../data"
import { bookHref, doctorHref } from "../href"
import { useDoctors } from "../store"

export type Chip = "all" | "in" | "later" | "away"

/**
 * One doctor card as the list shows it. On the real session `status`, `today`, `nextFree`, `rating` and `visits` are null (check-in,
 * appointments, hours, leave and reviews are not built) and the card says "Not available yet" (D49).
 */
export type CardDoctor = {
  key: string
  initials: string
  name: Bi
  title: Bi
  clinic: Bi | null
  room: string | null
  status: DoctorStatus | null
  statusLabel: Bi | null
  awayNote: Bi | null
  today: { seen: number; booked: number } | null
  nextFree: string | null
  rating: string | null
  visits: number | null
  alert: { type: CredentialType; days: number } | null
  blocked: boolean
  /** Where Open, the name and the menu go; null switches the control off (D49). */
  href: string | null
  scheduleHref: string | null
  settingsHref: string | null
  /** Null for a nurse or a therapist on the real session: they are listed only, so Book is switched off (D49, D268). */
  bookHref: string | null
}

export type Kpis = {
  doctors: number
  /** Figures with no source yet are null. */
  onDuty: number | null
  booked: number | null
  bookedDelta: number | null
  away: number | null
  onLeave: number | null
  offToday: number | null
  due: number
  expired: number
}

export type ClinicOption = { key: string; name: Bi }

/** The page of a doctor opens on every tab; a nurse or a therapist has Overview and Settings only, and cannot be booked (D268). */
const toCard = (r: ApiDoctorRow): CardDoctor => ({
  key: String(r.id),
  initials: r.initials,
  name: { en: r.name_en, ar: r.name_ar },
  title: { en: r.title_en ?? "", ar: r.title_ar ?? r.title_en ?? "" },
  clinic: r.clinic ? { en: r.clinic.name_en, ar: r.clinic.name_ar } : null,
  room: r.room,
  status: null,
  statusLabel: null,
  awayNote: null,
  today: null,
  nextFree: null,
  rating: null,
  visits: null,
  alert: r.credential_alert ? { type: r.credential_alert.type, days: r.credential_alert.days } : null,
  blocked: r.booking_blocked,
  href: doctorHref(String(r.id)),
  scheduleHref: r.staff_role === "doctor" ? doctorHref(String(r.id), "schedule") : null,
  settingsHref: doctorHref(String(r.id), "settings"),
  bookHref: r.staff_role === "doctor" ? `/appointments/new?doctor=${r.id}` : null,
})

const fromMock = (d: Doctor, clinicName: (key: string) => Bi): CardDoctor => {
  const a = cardAlert(d)
  return {
    key: d.key,
    initials: d.initials,
    name: d.name,
    title: d.title,
    clinic: clinicName(d.clinic),
    room: d.room,
    status: d.status,
    statusLabel: d.statusLabel,
    awayNote: d.awayNote ?? null,
    today: { seen: d.today.seen, booked: d.today.booked },
    nextFree: d.today.nextFree,
    rating: d.month.rating,
    visits: d.month.visits,
    alert: a ? { type: a.type, days: daysUntil(a.expires) } : null,
    blocked: isBlocked(d),
    href: doctorHref(d.key),
    scheduleHref: doctorHref(d.key, "schedule"),
    settingsHref: doctorHref(d.key, "settings"),
    bookHref: bookHref(d.key),
  }
}

/* ---------------------------------------------------------------- the KPI figures (one request, shared by the tabs and the page) */

type SummaryState = { data: DoctorsSummary | null; failed: boolean; at: number }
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
  inflight = getDoctorsSummary()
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

/** Forget the figures (the session ended; the next one may be another tenant). */
const resetSummary = () => publish({ data: null, failed: false, at: 0 })

/** The KPI figures of the real session. `null` while the first answer is on its way. */
export function useDoctorsSummary(): { data: DoctorsSummary | null; failed: boolean; reload: () => void } {
  const live = useAuthMode() === "api"
  const snap = React.useSyncExternalStore(subscribeSummary, () => summary, () => summary)
  React.useEffect(() => {
    if (!live) return
    void loadSummary()
    return onSessionEnded(resetSummary)
  }, [live])
  const reload = React.useCallback(() => void loadSummary(true), [])
  return { data: snap.data, failed: snap.failed, reload }
}

/* ---------------------------------------------------------------- the clinic select (loaded once) */

let clinicOptions: ClinicOption[] | null = null
let clinicLoad: Promise<void> | null = null
const clinicWatchers = new Set<() => void>()

function loadClinicOptions() {
  if (clinicOptions || clinicLoad) return clinicLoad ?? Promise.resolve()
  clinicLoad = listClinics({ search: "", status: null, perPage: 100 })
    .then((res) => {
      clinicOptions = res.data.map((c: ApiClinicRow) => ({ key: String(c.id), name: { en: c.name_en, ar: c.name_ar } }))
      for (const w of clinicWatchers) w()
    })
    .catch(() => undefined)
    .finally(() => {
      clinicLoad = null
    })
  return clinicLoad
}

/** The clinics of the session branch for the Clinic select: the Clinics API on the real session, the sample clinics otherwise. */
export function useClinicOptions(): ClinicOption[] {
  const live = useAuthMode() === "api"
  const mock = useClinics()
  const snap = React.useSyncExternalStore(
    (l) => {
      clinicWatchers.add(l)
      return () => {
        clinicWatchers.delete(l)
      }
    },
    () => clinicOptions,
    () => null
  )
  React.useEffect(() => {
    if (!live) return
    void loadClinicOptions()
    return onSessionEnded(() => {
      clinicOptions = null
      for (const w of clinicWatchers) w()
    })
  }, [live])
  return React.useMemo(() => (live ? (snap ?? []) : mock.map((c) => ({ key: c.key, name: c.name }))), [live, snap, mock])
}

/* ---------------------------------------------------------------- the list */

export type DoctorsSource = {
  /** True on the real session. */
  live: boolean
  cards: CardDoctor[]
  /** Sample build only: every doctor that matches, for the sample export (the API makes the real file). */
  allCards: CardDoctor[]
  /** Doctors that match the search, the clinic and the chip. */
  total: number
  /** The chip counts; they follow the search and the clinic. A null count has no source yet. */
  counts: Record<Chip, number | null> | null
  kpi: Kpis | null
  state: "loading" | "error" | "ready"
  /** A new search or clinic is on its way; the old cards stay on screen until it lands. */
  busy: boolean
  /** The next page (or the rest, on a phone) is on its way. */
  loadingMore: boolean
  /** More doctors exist on the server (real session) or in the sample list. */
  hasMore: boolean
  /** Desktop: the next 9. */
  showMore: () => void
  /** Phone: everything that is left. */
  showAll: () => void
  reload: () => void
}

/** Cards a page. */
export const PAGE = 9
/** Debounce of the search box before it asks the API. */
const SEARCH_WAIT = 100
const ALL_PAGE = 100

type Loaded = { key: string; rows: ApiDoctorRow[]; total: number; counts: ApiDoctorCounts; page: number; last: number }

const holds = (name: string) => holdsPermission(name)
const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holds(name), () => false)

/**
 * The doctors on the page. On the real session one GET fills the cards (9 a page) with the chip counts, and one GET fills the KPI
 * cards; a new search, clinic or role is one more GET (search waits 100 ms and the request before it is dropped); Show more asks the
 * next page and a phone's "Show n more" asks for the rest. In the sample build everything comes from the Doctors store.
 */
export function useDoctorsSource(query: string, chip: Chip, clinic: string, role: "all" | StaffRole = "all"): DoctorsSource {
  const live = useAuthMode() === "api"
  const mockDoctors = useDoctors()
  const mockClinics = useClinics()
  const { data: sum, reload: reloadSummary } = useDoctorsSummary()
  const clinicId = clinic === "all" ? null : Number(clinic)
  const staffRole = role === "all" ? undefined : role

  /* ---- sample build ---- */
  const [mockPages, setMockPages] = React.useState(1)
  const [mockAll, setMockAll] = React.useState(false)
  const mock = React.useMemo(() => {
    const active = mockDoctors.filter((d) => d.active)
    const inClinic = new Set(clinic === "all" ? [] : staffIn(clinic, mockDoctors).map((d) => d.key))
    const clinicName = (key: string): Bi => mockClinics.find((c) => c.key === key)?.name ?? { en: "", ar: "" }
    const q = query.trim().toLowerCase()
    const searched = active.filter(
      (d) =>
        (clinic === "all" || inClinic.has(d.key)) &&
        (role === "all" || staffRoleOf(d) === role) &&
        (!q || [d.name, d.title].some((v) => v.en.toLowerCase().includes(q) || v.ar.includes(query.trim())) || clinicName(d.clinic).en.toLowerCase().includes(q))
    )
    const match = (d: Doctor, c: Chip) => c === "all" || (c === "in" ? isInClinic(d) : c === "later" ? d.status === "later" : isAway(d))
    const rows = searched.filter((d) => match(d, chip))
    const counts: Record<Chip, number | null> = {
      all: searched.length,
      in: searched.filter((d) => match(d, "in")).length,
      later: searched.filter((d) => match(d, "later")).length,
      away: searched.filter((d) => match(d, "away")).length,
    }
    return { rows, counts, kpi: doctorKpis(mockDoctors), clinicName }
  }, [mockDoctors, mockClinics, query, chip, clinic, role])
  // A new search, clinic or chip starts again at the first page.
  const mockKey = `${query}|${chip}|${clinic}|${role}`
  const [seenMockKey, setSeenMockKey] = React.useState(mockKey)
  if (seenMockKey !== mockKey) {
    setSeenMockKey(mockKey)
    setMockPages(1)
    setMockAll(false)
  }

  /* ---- real session ---- */
  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (!live || query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const key = `${dq.trim()}|${clinic}|${role}|${attempt}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const latest = React.useRef(key)
  React.useEffect(() => {
    latest.current = key
  }, [key])

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listDoctors({ search: dq, clinicId, staffRole }, 1, PAGE, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ key, rows: res.data, total: res.meta.total, counts: res.meta.counts, page: 1, last: res.meta.last_page })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(key)
      }
    )
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, dq, clinic, role, key])

  const q = React.useMemo(() => ({ search: dq, clinicId, staffRole }), [dq, clinicId, staffRole])
  const showMoreLive = React.useCallback(async () => {
    if (!data || loadingMore || data.page >= data.last || data.key !== key) return
    setLoadingMore(true)
    try {
      const res = await listDoctors(q, data.page + 1, PAGE)
      if (latest.current === data.key) setData({ ...data, rows: [...data.rows, ...res.data], total: res.meta.total, counts: res.meta.counts, page: res.meta.page, last: res.meta.last_page })
    } catch {
      // The cards stay; the button is there to try again.
    } finally {
      setLoadingMore(false)
    }
  }, [data, loadingMore, key, q])

  const showAllLive = React.useCallback(async () => {
    if (!data || loadingMore || data.page >= data.last || data.key !== key) return
    setLoadingMore(true)
    try {
      // The server pages here too: the whole list in pages of 100, the nine already shown replaced by the first of them.
      let page = 1
      let rows: ApiDoctorRow[] = []
      let res = await listDoctors(q, page, ALL_PAGE)
      rows = res.data
      while (page < res.meta.last_page && res.data.length > 0) {
        page += 1
        res = await listDoctors(q, page, ALL_PAGE)
        rows = [...rows, ...res.data]
      }
      if (latest.current === data.key) setData({ ...data, rows, total: res.meta.total, counts: res.meta.counts, page: data.last, last: data.last })
    } catch {
      // The cards stay; the button is there to try again.
    } finally {
      setLoadingMore(false)
    }
  }, [data, loadingMore, key, q])

  const apiCards = React.useMemo(() => (data ? data.rows.map(toCard) : []), [data])
  const mockCards = React.useMemo(() => mock.rows.map((d) => fromMock(d, mock.clinicName)), [mock])

  const reload = React.useCallback(() => {
    setAttempt((n) => n + 1)
    reloadSummary()
  }, [reloadSummary])

  if (!live) {
    const shownRows = mockAll ? mockCards : mockCards.slice(0, mockPages * PAGE)
    const due = mockDoctors.filter((d) => d.active).flatMap(dueCredentials)
    return {
      live,
      cards: shownRows,
      allCards: mockCards,
      total: mockCards.length,
      counts: mock.counts,
      kpi: {
        doctors: mock.kpi.doctors,
        onDuty: mock.kpi.onDuty,
        booked: mock.kpi.booked,
        bookedDelta: mock.kpi.bookedDelta,
        away: mock.kpi.away,
        onLeave: mock.kpi.onLeave,
        offToday: mock.kpi.offToday,
        due: due.length,
        expired: due.filter((c) => credStatus(c) === "expired").length,
      },
      state: "ready",
      busy: false,
      loadingMore: false,
      hasMore: shownRows.length < mockCards.length,
      showMore: () => setMockPages((n) => n + 1),
      showAll: () => setMockAll(true),
      reload,
    }
  }

  return {
    live,
    cards: apiCards,
    allCards: [],
    total: data?.total ?? 0,
    counts: data ? { all: data.counts.all, in: data.counts.in, later: data.counts.later, away: data.counts.away } : null,
    kpi: sum && {
      doctors: sum.doctors,
      onDuty: sum.on_duty,
      booked: sum.booked_today,
      bookedDelta: sum.booked_change_pct,
      away: sum.away,
      onLeave: sum.on_leave,
      offToday: sum.off_today,
      due: sum.credentials_due,
      expired: sum.credentials_expired,
    },
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !!data && data.key !== key && failed !== key,
    loadingMore,
    hasMore: !!data && data.rows.length < data.total,
    showMore: () => void showMoreLive(),
    showAll: () => void showAllLive(),
    reload,
  }
}

/**
 * The page's Export and Add doctor buttons. On the real session the buttons need `doctors.export` (or `.own`) and `doctors.create`
 * (or `.own`), and the API makes the file for the filtered list in the page's language.
 */
export function useDoctorActions(query: string, clinic: string, role: "all" | StaffRole): { live: boolean; canExport: boolean; canCreate: boolean; exportXlsx: () => Promise<boolean> } {
  const live = useAuthMode() === "api"
  const locale = useLocale()
  const exp = useHolds("doctors.export")
  const expOwn = useHolds("doctors.export.own")
  const create = useHolds("doctors.create")
  const createOwn = useHolds("doctors.create.own")
  const exportXlsx = React.useCallback(async (): Promise<boolean> => {
    try {
      const blob = await exportDoctors({ search: query, clinicId: clinic === "all" ? null : Number(clinic), staffRole: role === "all" ? undefined : role }, locale === "ar" ? "ar" : "en")
      saveBlob(blob, `doctors-${stamp()}.xlsx`)
      return true
    } catch {
      return false
    }
  }, [query, clinic, role, locale])
  return { live, canExport: exp || expOwn, canCreate: create || createOwn, exportXlsx }
}
