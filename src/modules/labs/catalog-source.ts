"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import {
  addLabTest,
  exportLabTests,
  listLabTests,
  setLabTestActive,
  ApiError,
  type ApiLabSection,
  type ApiLabTestRow,
  type LabCatalogMeta,
  type LabTestQuery,
  type NewLabTestInput,
} from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { can, holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { saveBlob, stamp } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { PANEL_TESTS, type Section, type TestDef, type TubeKey } from "./data"
import { labCan } from "./roles"
import { setTestActive, useCatalog, useLabRole } from "./store"

export type CatalogFilter = "all" | "chemistry" | "hematology" | "hormones" | "microbiology" | "panels"

/** The server shows 25 a page (docs/api/lab-catalog.md). */
export const CATALOG_PAGE = 25

/** One catalog row as the table shows it. `id` is the API id on the real session and the sample key in the sample build. */
export type CatalogRow = { id: string; code: string; name: Bi; section: Section; tube: TubeKey; tatH: number; price: number; active: boolean }

export type CatalogSource = {
  /** True on the real session. */
  live: boolean
  rows: CatalogRow[]
  /** Rows that match the search and the filter. */
  total: number
  page: number
  pageCount: number
  setPage: (page: number) => void
  /** The card line: `null` while the first answer is on its way. */
  counts: { tests: number; panels: number } | null
  state: "loading" | "error" | "ready"
  /** A new filter, search or page is on its way; the old rows stay on screen until it lands. */
  busy: boolean
  reload: () => void
  canEdit: boolean
  /** Next free code of a section (live: from the server; sample: computed by the dialog). */
  nextCodes: Record<Section, string> | null
  /** Switch a test on or off. False when the request failed (the switch flips back). */
  setActive: (row: CatalogRow, on: boolean) => Promise<boolean>
  /** True when a test already uses this code (live only). */
  codeTaken: (code: string) => Promise<boolean>
  save: (input: NewLabTestInput) => Promise<SaveResult>
}

export type SaveResult = { ok: true } | { ok: false; kind: "code" } | { ok: false; kind: "fields" } | { ok: false; kind: "failed" }

/** Debounce of the search box before it asks the API. */
const SEARCH_WAIT = 100

const toRow = (r: ApiLabTestRow): CatalogRow => ({
  id: String(r.id),
  code: r.code,
  name: { en: r.name_en, ar: r.name_ar },
  section: r.section,
  tube: r.tube,
  tatH: r.tat_routine_h,
  price: r.price_sar,
  active: r.active,
})

const mockRow = (x: TestDef): CatalogRow => ({ id: x.key, code: x.code, name: x.name, section: x.section, tube: x.tube, tatH: x.tatH, price: x.price, active: x.active })

/** The designed tests with a catalog price, and the tests added with Add test (the order-only placeholders are not priced yet). */
const listed = (x: TestDef) => x.price > 0 || !!x.custom

const matches = (x: TestDef, f: CatalogFilter) => f === "all" || (f === "panels" ? PANEL_TESTS.includes(x.key) : x.section === f)

const useHolds = (name: string) =>
  React.useSyncExternalStore(
    subscribeSignedIn,
    () => holdsPermission(name),
    () => false
  )

type Loaded = { key: string; rows: ApiLabTestRow[]; total: number; lastPage: number; meta: LabCatalogMeta }

/**
 * The catalog on the page. On the real session (`api`) one GET fills a page of 25 (rows, the card counts and the next free
 * code of each section); a new filter or search is one more GET (search waits 100 ms and the request before it is dropped);
 * the Active switch is one PATCH and Add test one POST, and both answer with the new counts. In the sample build (`mock`)
 * everything comes from the Labs store as before.
 */
export function useCatalogSource(filter: CatalogFilter, query: string): CatalogSource {
  const mode = useAuthMode()
  const live = mode === "api"
  const role = useLabRole()
  const mockAll = useCatalog()
  const [page, setPageState] = React.useState(1)

  // The page goes back to 1 when the filter or the search changes.
  const viewKey = `${filter}|${query.trim()}`
  const [pageFor, setPageFor] = React.useState(viewKey)
  if (pageFor !== viewKey) {
    setPageFor(viewKey)
    setPageState(1)
  }
  const setPage = React.useCallback((p: number) => setPageState(p), [])

  /* ---- sample build ---- */
  const mockRows = React.useMemo(() => {
    if (live) return []
    const q = query.trim().toLowerCase()
    return mockAll.filter(listed).filter((x) => matches(x, filter) && (!q || x.code.includes(q) || x.name.en.toLowerCase().includes(q) || x.name.ar.includes(query.trim())))
  }, [live, mockAll, filter, query])

  /* ---- real session ---- */
  const [dq, setDq] = React.useState(query)
  React.useEffect(() => {
    if (!live || query === dq) return
    const id = window.setTimeout(() => setDq(query), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, query, dq])

  const [attempt, setAttempt] = React.useState(0)
  const key = `${filter}|${dq.trim()}|${page}|${attempt}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [meta, setMeta] = React.useState<LabCatalogMeta | null>(null)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    const q: LabTestQuery = { search: dq, section: filter === "all" || filter === "panels" ? null : (filter as ApiLabSection), panel: filter === "panels" }
    listLabTests(q, page, ctl.signal).then(
      (res) => {
        setFailed(null)
        setMeta({ counts: res.meta.counts, next_codes: res.meta.next_codes })
        setData({ key, rows: res.data, total: res.meta.total, lastPage: res.meta.last_page, meta: res.meta })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailed(key)
      }
    )
    return () => ctl.abort()
  }, [live, filter, dq, page, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  const apiRows = React.useMemo(() => (data ? data.rows.map(toRow) : []), [data])

  const setActive = React.useCallback(
    async (row: CatalogRow, on: boolean): Promise<boolean> => {
      if (!live) {
        setTestActive(row.id, on)
        return true
      }
      try {
        const res = await setLabTestActive(Number(row.id), on)
        setMeta({ counts: res.meta.counts, next_codes: res.meta.next_codes })
        setData((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === res.data.id ? res.data : r)) } : d))
        return true
      } catch {
        return false
      }
    },
    [live]
  )

  const codeTaken = React.useCallback(
    async (code: string): Promise<boolean> => {
      if (!live) return false
      // Codes sort first when they match from the start, so an exact match is the first row of this search.
      const res = await listLabTests({ search: code, section: null, panel: false }, 1)
      return res.data.some((r) => r.code.toLowerCase() === code.toLowerCase())
    },
    [live]
  )

  const save = React.useCallback(
    async (input: NewLabTestInput): Promise<SaveResult> => {
      try {
        const res = await addLabTest(input)
        setMeta({ counts: res.meta.counts, next_codes: res.meta.next_codes })
        reload()
        return { ok: true }
      } catch (e) {
        if (e instanceof ApiError && e.status === 422) return e.fieldErrors?.code ? { ok: false, kind: "code" } : { ok: false, kind: "fields" }
        return { ok: false, kind: "failed" }
      }
    },
    [reload]
  )

  const editHeld = useHolds("lab.catalog.edit")

  if (!live) {
    return {
      live,
      rows: mockRows.map(mockRow),
      total: mockRows.length,
      page: 1,
      pageCount: 1,
      setPage,
      counts: null,
      state: "ready",
      busy: false,
      reload,
      canEdit: labCan(role, "catalog"),
      nextCodes: null,
      setActive,
      codeTaken,
      save,
    }
  }

  const busy = !!data && data.key !== key && failed !== key
  return {
    live,
    rows: apiRows,
    total: data?.total ?? 0,
    page,
    pageCount: Math.max(1, data?.lastPage ?? 1),
    setPage,
    counts: meta?.counts ?? null,
    state: failed === key ? "error" : data ? "ready" : "loading",
    busy,
    reload,
    canEdit: editHeld,
    nextCodes: meta?.next_codes ?? null,
    setActive,
    codeTaken,
    save,
  }
}

/**
 * Export on the page header. On the real session the API makes the file (the whole catalog, in the page's language) and
 * the button needs `lab.export` or `lab.export.own`; in the sample build the page makes it from the sample list.
 */
export function useCatalogExport(): { live: boolean; canExport: boolean; exportXlsx: () => Promise<boolean> } {
  const live = useAuthMode() === "api"
  const locale = useLocale()
  const held = useHolds("lab.export")
  const heldOwn = useHolds("lab.export.own")
  const exportXlsx = React.useCallback(async (): Promise<boolean> => {
    try {
      const blob = await exportLabTests(locale === "ar" ? "ar" : "en")
      saveBlob(blob, `lab-test-catalog-${stamp()}.xlsx`)
      return true
    } catch {
      return false
    }
  }, [locale])
  return { live, canExport: live ? held || heldOwn : can("lab", "export"), exportXlsx }
}
