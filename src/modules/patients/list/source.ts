"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { onSessionEnded } from "@/lib/api"
import {
  countPatients,
  getPatientStats,
  getPatientSummary,
  listPatientBranches,
  listPatients,
  type ApiPatientBranch,
  type ApiPatientCounts,
  type ApiPatientRow,
  type ApiPatientStats,
  type ApiPatientSummary,
  type PatientListQuery,
} from "@/lib/api/patients-list"
import { useAuthMode } from "@/components/shell/session"
import type { Bi } from "@/lib/mock/bi"
import { AGE_GROUPS, KPI_DELTAS, patientDetails, filterPatients, patientStats, type AgeGroup, type Patient, type PatientQuery, type PatientVisit, type RegionKey, type Tag } from "../data"
import { usePatientsStore } from "../store"

/** Rows a page (the screen's pager and Load more). */
export const PAGE = 8

/** A row as the list, the row menu and the dialogs show it. The sample build uses the mock `Patient`; the API fills `id` with the numeric patient id. */
export type ListPatient = Omit<Patient, "branch" | "age"> & { age: number | null }

const PEOPLE: Record<string, Bi> = { regular: { en: "Regular", ar: "عادي" }, vip: { en: "VIP", ar: "VIP" } }

const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : "")

export function toListPatient(r: ApiPatientRow): ListPatient {
  return {
    id: String(r.id),
    mrn: r.mrn,
    initials: r.initials,
    name: { en: r.name_en, ar: r.name_ar },
    gender: r.gender,
    age: r.age,
    mobile: r.mobile,
    region: r.region,
    city: r.city ? { en: r.city.name_en, ar: r.city.name_ar } : undefined,
    tags: r.tags,
    lastVisit: day(r.last_visit_at),
    visits: r.visits_count,
    registered: day(r.registered_at),
    duplicateOf: r.duplicate_of ? String(r.duplicate_of.id) : undefined,
  }
}

export const toApiQuery = (q: PatientQuery): PatientListQuery => {
  const branch = q.branch && q.branch !== "all" ? Number(q.branch) : undefined
  return {
    q: q.q,
    chip: q.chip,
    gender: q.gender === "male" || q.gender === "female" ? q.gender : undefined,
    ageFrom: q.ageFrom,
    ageTo: q.ageTo,
    region: q.region && q.region !== "all" ? q.region : undefined,
    branch: branch && Number.isFinite(branch) ? branch : undefined,
    from: q.from,
    to: q.to,
    tags: q.tags,
  }
}

/* ---------------------------------------------------------------- changes (VIP, ban, archive): the list and the cards reload */

let version = 0
const changeWatchers = new Set<() => void>()
const subscribeChanges = (l: () => void) => {
  changeWatchers.add(l)
  return () => {
    changeWatchers.delete(l)
  }
}

/** A file was marked VIP, banned or archived on the API: the list, the chip counts and the KPI cards read again. */
export function notifyPatientsChanged() {
  version += 1
  void loadStats(true)
  for (const w of changeWatchers) w()
}

/* ---------------------------------------------------------------- the KPI cards and the charts (one request, shared) */

export type StatsView = {
  total: number
  newThisMonth: number
  vip: number
  incomplete: number
  /** The change shown on each card; null hides the delta (no history to compare). */
  deltas: { total: string | null; newThisMonth: string | null; vip: string | null; incomplete: string | null }
  gender: { male: number; female: number; unset: number }
  ageGroups: { key: AgeGroup; range: string; count: number }[]
  regions: { key: RegionKey; count: number }[]
}

const signed = (v: number | null, unit: string) => (v === null ? null : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}${unit}`)

const toStats = (s: ApiPatientStats): StatsView => ({
  total: s.total,
  newThisMonth: s.new_this_month,
  vip: s.vip,
  incomplete: s.incomplete,
  deltas: {
    total: signed(s.deltas.total_pct, "%"),
    newThisMonth: signed(s.deltas.new_pct, "%"),
    vip: signed(s.deltas.vip_added, ""),
    incomplete: signed(s.deltas.incomplete_change, ""),
  },
  gender: s.gender,
  ageGroups: s.age_groups.map((g) => ({ key: g.key, range: AGE_GROUPS.find((a) => a.key === g.key)?.range ?? "", count: g.count })),
  regions: s.regions,
})

type StatsState = { data: StatsView | null; failed: boolean; at: number }
let stats: StatsState = { data: null, failed: false, at: 0 }
let statsInflight: Promise<void> | null = null
const statsWatchers = new Set<() => void>()
/** The KPI cards and the three charts share one answer; it is asked again after this long. */
const STATS_FRESH_MS = 15_000

const publishStats = (next: StatsState) => {
  stats = next
  for (const w of statsWatchers) w()
}

function loadStats(force = false) {
  if (statsInflight) return statsInflight
  if (!force && stats.data && Date.now() - stats.at < STATS_FRESH_MS) return Promise.resolve()
  statsInflight = getPatientStats(undefined, force)
    .then(
      (res) => publishStats({ data: toStats(res.data), failed: false, at: Date.now() }),
      () => publishStats({ ...stats, failed: true })
    )
    .finally(() => {
      statsInflight = null
    })
  return statsInflight
}

const subscribeStats = (l: () => void) => {
  statsWatchers.add(l)
  return () => {
    statsWatchers.delete(l)
  }
}

const resetStats = () => publishStats({ data: null, failed: false, at: 0 })

const mockStats = (list: Patient[]): StatsView => {
  const s = patientStats(list)
  return {
    total: s.total,
    newThisMonth: s.newThisMonth,
    vip: s.vip,
    incomplete: s.incomplete,
    deltas: { total: KPI_DELTAS.total, newThisMonth: KPI_DELTAS.newThisMonth, vip: KPI_DELTAS.vip, incomplete: KPI_DELTAS.incomplete },
    gender: s.gender,
    ageGroups: s.ageGroups.map((g) => ({ key: g.key, range: g.range, count: g.count })),
    regions: s.regions,
  }
}

/** The KPI and chart figures: the API on a real session (read once, shared by the cards and the charts), the sample store otherwise. */
export function usePatientStats(): { data: StatsView | null; failed: boolean; live: boolean; reload: () => void } {
  const live = useAuthMode() === "api"
  const { patients } = usePatientsStore()
  const snap = React.useSyncExternalStore(subscribeStats, () => stats, () => stats)
  React.useEffect(() => {
    if (!live) return
    void loadStats()
    return onSessionEnded(resetStats)
  }, [live])
  const mock = React.useMemo(() => (live ? null : mockStats(patients)), [live, patients])
  const reload = React.useCallback(() => void loadStats(true), [])
  return { data: live ? snap.data : mock, failed: live && snap.failed, live, reload }
}

/* ---------------------------------------------------------------- the list */

export type ChipKey = "all" | Tag

export type PatientListSource = {
  live: boolean
  /** The rows of the current page (the table). */
  pageRows: ListPatient[]
  /** The cards of a phone: the first page and every page loaded with Load more. */
  cards: ListPatient[]
  /** Ids of every file that matches (the sample build only; the real session asks the API for them on Select all). */
  allIds: string[]
  /** Files that match the chosen chip. */
  total: number
  pageCount: number
  current: number
  /** The chip counts follow the search and the filters, not the chip. */
  counts: Record<ChipKey, number>
  state: "loading" | "error" | "ready"
  /** A new search, filter or page is on its way; the old rows stay on screen until it lands. */
  busy: boolean
  hasMore: boolean
  loadingMore: boolean
  loadMore: () => void
  reload: () => void
}

const EMPTY_COUNTS: Record<ChipKey, number> = { all: 0, vip: 0, banned: 0, incomplete: 0, duplicate: 0 }
const toCounts = (c: ApiPatientCounts): Record<ChipKey, number> => ({ all: c.all, vip: c.vip, banned: c.banned, incomplete: c.incomplete, duplicate: c.duplicate })

type Loaded = { key: string; rows: ListPatient[]; total: number; counts: Record<ChipKey, number>; last: number }

/**
 * The patients on the page. On the real session one GET fills the table (8 a page) with the total and the chip counts; a new
 * search, chip, filter or page is one more GET and the request before it is dropped; on a phone Load more asks for the next
 * page and adds it. In the sample build everything comes from the Patients store.
 */
export function usePatientList(query: PatientQuery, page: number, mobile: boolean): PatientListSource {
  const live = useAuthMode() === "api"
  const locale = useLocale()
  const { patients } = usePatientsStore()
  const changed = React.useSyncExternalStore(subscribeChanges, () => version, () => 0)

  /* ---- sample build ---- */
  const [mobileCount, setMobileCount] = React.useState(PAGE)
  const mock = React.useMemo(() => {
    if (live) return null
    const withoutChip = filterPatients(patients, { ...query, chip: "all" }, locale)
    const rows = filterPatients(patients, query, locale)
    const counts: Record<ChipKey, number> = {
      all: withoutChip.length,
      vip: withoutChip.filter((p) => p.tags.includes("vip")).length,
      banned: withoutChip.filter((p) => p.tags.includes("banned")).length,
      incomplete: withoutChip.filter((p) => p.tags.includes("incomplete")).length,
      duplicate: withoutChip.filter((p) => p.tags.includes("duplicate")).length,
    }
    return { rows, counts }
  }, [live, patients, query, locale])

  /* ---- real session ---- */
  const apiQuery = React.useMemo(() => toApiQuery(query), [query])
  const filterKey = JSON.stringify(apiQuery)
  const fetchPage = mobile ? 1 : page
  const [attempt, setAttempt] = React.useState(0)
  const key = `${filterKey}|${fetchPage}|${attempt}|${changed}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [more, setMore] = React.useState<{ key: string; rows: ListPatient[]; pages: number }>({ key: "", rows: [], pages: 0 })
  const [loadingMore, setLoadingMore] = React.useState(false)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listPatients(apiQuery, fetchPage, PAGE, ctl.signal).then(
      (res) => {
        setFailed(null)
        setData({ key, rows: res.data.map(toListPatient), total: res.meta.total, counts: toCounts(res.meta.counts), last: res.meta.last_page })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(key)
      }
    )
    return () => ctl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, key])

  React.useEffect(() => {
    if (!live) return
    return onSessionEnded(() => setData(null))
  }, [live])

  const loadMoreLive = React.useCallback(() => {
    if (!data) return
    const base = more.key === key ? more : { key, rows: [] as ListPatient[], pages: 0 }
    setLoadingMore(true)
    listPatients(apiQuery, 2 + base.pages, PAGE).then(
      (res) => setMore({ key, rows: [...base.rows, ...res.data.map(toListPatient)], pages: base.pages + 1 }),
      () => undefined
    ).finally(() => setLoadingMore(false))
  }, [data, more, key, apiQuery])

  // A new search, filter or chip starts the phone's list again.
  const [seenFilters, setSeenFilters] = React.useState(filterKey)
  if (seenFilters !== filterKey) {
    setSeenFilters(filterKey)
    setMobileCount(PAGE)
  }

  if (!live) {
    const rows = mock!.rows
    const pageCount = Math.max(1, Math.ceil(rows.length / PAGE))
    const current = Math.min(page, pageCount)
    return {
      live,
      pageRows: rows.slice((current - 1) * PAGE, current * PAGE),
      cards: rows.slice(0, mobileCount),
      allIds: rows.map((p) => p.id),
      total: rows.length,
      pageCount,
      current,
      counts: mock!.counts,
      state: "ready",
      busy: false,
      hasMore: mobileCount < rows.length,
      loadingMore: false,
      loadMore: () => setMobileCount((c) => c + PAGE),
      reload: () => undefined,
    }
  }

  const fresh = data?.key === key
  const total = data?.total ?? 0
  const pageCount = Math.max(1, data?.last ?? 1)
  const cards = data ? [...data.rows, ...(more.key === key ? more.rows : [])] : []
  return {
    live,
    pageRows: data?.rows ?? [],
    cards,
    allIds: [],
    total,
    pageCount,
    current: Math.min(page, pageCount),
    counts: data?.counts ?? EMPTY_COUNTS,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy: !fresh && failed !== key,
    hasMore: cards.length < total,
    loadingMore,
    loadMore: loadMoreLive,
    reload: () => setAttempt((a) => a + 1),
  }
}

/* ---------------------------------------------------------------- the Filters panel: branches (loaded once) and the live count */

export type BranchOption = { key: string; name: Bi }

let branchOptions: BranchOption[] | null = null
let branchLoad: Promise<void> | null = null
const branchWatchers = new Set<() => void>()

function loadBranches() {
  if (branchOptions || branchLoad) return branchLoad ?? Promise.resolve()
  branchLoad = listPatientBranches()
    .then((res) => {
      branchOptions = res.data.map((b: ApiPatientBranch) => ({ key: String(b.id), name: { en: b.name_en, ar: b.name_ar } }))
      for (const w of branchWatchers) w()
    })
    .catch(() => undefined)
    .finally(() => {
      branchLoad = null
    })
  return branchLoad
}

/** The branches of the Branch select (the API on a real session, read once); null in the sample build, which has its own three. */
export function usePatientBranches(): BranchOption[] | null {
  const live = useAuthMode() === "api"
  const snap = React.useSyncExternalStore(
    (l) => {
      branchWatchers.add(l)
      return () => {
        branchWatchers.delete(l)
      }
    },
    () => branchOptions,
    () => null
  )
  React.useEffect(() => {
    if (!live) return
    void loadBranches()
    return onSessionEnded(() => {
      branchOptions = null
      for (const w of branchWatchers) w()
    })
  }, [live])
  return live ? (snap ?? []) : null
}

/** "Show N patients": the number behind the draft filters. One GET on a real session (the one before it is dropped). */
export function usePatientCount(draft: PatientQuery, enabled: boolean): number | null {
  const live = useAuthMode() === "api"
  const locale = useLocale()
  const { patients } = usePatientsStore()
  const mock = React.useMemo(() => (live ? 0 : filterPatients(patients, draft, locale).length), [live, patients, draft, locale])
  const apiQuery = React.useMemo(() => toApiQuery(draft), [draft])
  const key = JSON.stringify(apiQuery)
  const [got, setGot] = React.useState<{ key: string; count: number } | null>(null)
  React.useEffect(() => {
    if (!live || !enabled) return
    const ctl = new AbortController()
    const id = window.setTimeout(() => {
      countPatients(apiQuery, ctl.signal).then(
        (res) => setGot({ key, count: res.data.count }),
        () => undefined
      )
    }, 120)
    return () => {
      window.clearTimeout(id)
      ctl.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, enabled, key])
  if (!live) return mock
  return got?.key === key ? got.count : null
}

/* ---------------------------------------------------------------- the side sheet */

export type SheetDetails = {
  whatsapp: string | null
  /** Ready to show: the API sends it masked, the sample build masks it here. */
  nationalId: string | null
  birthDate: string | null
  birthEstimated: boolean
  nationality: Bi | null
  region: Bi | null
  district: Bi | null
  insurance: Bi | null
  classification: Bi
  registeredBy: Bi | null
  bloodType: string | null
  /** null = the visits module is not built yet ("Not available yet"). */
  visitsList: PatientVisit[] | null
  /** The activity feed beyond the registration line; null on the real session (no visits yet). */
  activityVisits: PatientVisit[]
  duplicate?: { id: string; mrn: string; name: Bi }
  files: { name: string }[]
}

export type SheetState = { status: "loading" | "error" | "missing" | "ready"; patient?: ListPatient; details?: SheetDetails; reload: () => void }

const maskId = (id: string | null) => (id ? `${id.slice(0, 1)}•••••••${id.slice(-2)}` : null)

const toSheet = (s: ApiPatientSummary): { patient: ListPatient; details: SheetDetails } => {
  const patient = toListPatient(s)
  const ins = s.insurance
  const by = s.registered_by
  return {
    patient,
    details: {
      whatsapp: s.whatsapp,
      nationalId: s.national_id,
      birthDate: s.birth_date,
      birthEstimated: s.birth_estimated,
      nationality: s.nationality ? { en: s.nationality.name_en, ar: s.nationality.name_ar } : null,
      region: s.region_city ? { en: s.region_city.name_en, ar: s.region_city.name_ar } : null,
      district: s.district ? { en: s.district, ar: s.district } : null,
      insurance: ins ? { en: [ins.insurer_en, ins.class_en].filter(Boolean).join(" · "), ar: [ins.insurer_ar, ins.class_ar].filter(Boolean).join(" · ") } : null,
      classification: PEOPLE[s.classification ?? "regular"] ?? PEOPLE.regular,
      registeredBy: by ? { en: by, ar: by } : null,
      bloodType: s.blood_type,
      visitsList: null,
      activityVisits: [],
      duplicate: s.duplicate_of ? { id: String(s.duplicate_of.id), mrn: s.duplicate_of.mrn, name: { en: s.duplicate_of.name_en, ar: s.duplicate_of.name_ar } } : undefined,
      files: s.files.map((f) => ({ name: f.name ?? "" })),
    },
  }
}

/** The patient of the open side sheet (`?patient=`): the summary of the API on a real session, the sample store otherwise. */
export function usePatientSheet(id: string | null): SheetState {
  const live = useAuthMode() === "api"
  const { get } = usePatientsStore()
  const num = Number(id)
  const validId = Number.isInteger(num) && num >= 1
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ id: string; attempt: number; result: ReturnType<typeof toSheet> | "missing" | "error" } | null>(null)

  React.useEffect(() => {
    if (!live || !id || !validId) return
    const num = Number(id)
    const ctl = new AbortController()
    getPatientSummary(num, ctl.signal).then(
      (res) => setGot({ id, attempt, result: toSheet(res.data) }),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ id, attempt, result: (e as { code?: string })?.code === "not_found" ? "missing" : "error" })
      }
    )
    return () => ctl.abort()
  }, [live, id, attempt, validId])

  const reload = React.useCallback(() => setAttempt((a) => a + 1), [])
  if (!id) return { status: "loading", reload }
  if (!live) {
    const p = get(id)
    if (!p) return { status: "missing", reload }
    const d = patientDetails(p)
    return {
      status: "ready",
      reload,
      patient: p,
      details: {
        whatsapp: d.whatsapp,
        nationalId: maskId(d.nationalId),
        birthDate: d.birthDate,
        birthEstimated: !!d.birthEstimated,
        nationality: d.nationality,
        region: p.city ?? null,
        district: d.district,
        insurance: d.insurance,
        classification: d.classification,
        registeredBy: d.registeredBy,
        bloodType: d.bloodType,
        visitsList: d.visitsList,
        activityVisits: d.visitsList.slice(0, 3),
        duplicate: d.duplicate ? { id: d.duplicate.mrn, mrn: d.duplicate.mrn, name: d.duplicate.name } : undefined,
        files: [],
      },
    }
  }
  if (!validId) return { status: "missing", reload }
  if (!got || got.id !== id || got.attempt !== attempt) return { status: "loading", reload }
  if (got.result === "missing" || got.result === "error") return { status: got.result, reload }
  return { status: "ready", reload, patient: got.result.patient, details: got.result.details }
}
