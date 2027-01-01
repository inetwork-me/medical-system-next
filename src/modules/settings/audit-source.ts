"use client"

import * as React from "react"

import { exportAudit, listAudit, type ApiAuditRow, type AuditList } from "@/lib/api"
import { useAuthMode } from "@/components/shell/session"
import { csvBlob, saveBlob } from "@/lib/export/files"
import { clinicToday } from "@/lib/calendar"
import { SET_TODAY } from "./data"
import { useAuditLog, writeAudit, type AuditEntry, type AuditKind } from "./store"

export const FIRST = 6
export const MORE = 20

/** Debounce of the search box before it asks the API (the search budget is 150 ms). */
const SEARCH_WAIT = 100

export type AuditFilter = "all" | Exclude<AuditKind, "send">

export type AuditSource = {
  rows: AuditEntry[]
  /** Rows that match, for "Showing n of m". On the real session it stops at 10,000 (`totalCapped`). */
  total: number
  totalCapped: boolean
  hasMore: boolean
  /** Failed sign-ins in the whole log (the "Failed · n" segment). */
  failed: number
  state: "loading" | "error" | "ready"
  /** A new filter or search is on its way; the old rows stay on screen until it lands. */
  busy: boolean
  reload: () => void
  /** Show more: the number of rows added, or null when the request failed. */
  more: () => Promise<number | null>
  exportCsv: () => Promise<boolean>
  /** True on the real session: the API writes the audit rows; the sample build writes its own. */
  live: boolean
}

const pad = (n: number) => String(n).padStart(2, "0")

/** The server's ISO time as the screen's local `YYYY-MM-DDTHH:mm`. */
function localStamp(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** API row -> the screen's row. */
export function toEntry(r: ApiAuditRow): AuditEntry {
  return {
    id: String(r.id),
    at: localStamp(r.at),
    who: { en: r.who.en, ar: r.who.ar },
    initials: r.who.initials,
    kind: r.kind,
    what: { en: r.what.en, ar: r.what.ar ?? r.what.en },
    where: (r.where ?? "general") as AuditEntry["where"],
    ip: r.ip ?? "—",
  }
}

type Loaded = { key: string; rows: ApiAuditRow[]; total: number; capped: boolean; hasMore: boolean; cursor: number | null; failed: number }

/**
 * The audit rows on the page. On the real session one GET fills the first page (6 rows, the footer count and the failed
 * sign-in count); Show more adds 20 with the cursor and never reloads; a new filter or search is one more GET (search waits
 * 100 ms and the request before it is dropped). In the sample build (`mock`) everything comes from the Settings store.
 */
export function useAuditSource(filter: AuditFilter, q: string, whereText: (w: AuditEntry["where"]) => string): AuditSource {
  const mode = useAuthMode()
  const live = mode === "api"
  const mockLog = useAuditLog()

  /* ---- sample build ---- */
  const words = q.trim().toLowerCase()
  const mockKey = `${filter}|${words}`
  const [mockShown, setMockShown] = React.useState({ key: mockKey, n: FIRST })
  const shown = mockShown.key === mockKey ? mockShown.n : FIRST
  const mockRows = React.useMemo(
    () =>
      live
        ? []
        : mockLog.filter((e) => {
            if (filter !== "all" && e.kind !== filter) return false
            if (!words) return true
            return [e.who.en, e.who.ar, e.what.en, e.what.ar, e.ip, whereText(e.where)].join(" ").toLowerCase().includes(words)
          }),
    [live, mockLog, filter, words, whereText]
  )

  /* ---- real session ---- */
  const [dq, setDq] = React.useState(q)
  React.useEffect(() => {
    if (!live || q === dq) return
    const id = window.setTimeout(() => setDq(q), SEARCH_WAIT)
    return () => window.clearTimeout(id)
  }, [live, q, dq])

  const [attempt, setAttempt] = React.useState(0)
  const key = `${filter}|${dq.trim()}|${attempt}`
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const moving = React.useRef(false)

  React.useEffect(() => {
    if (!live) return
    const ctl = new AbortController()
    listAudit({ filter, q: dq }, { limit: FIRST }, { signal: ctl.signal }).then(
      (res: AuditList) => {
        setFailedKey(null)
        setData({
          key,
          rows: res.data,
          total: res.meta.total ?? res.data.length,
          capped: res.meta.total_capped ?? false,
          hasMore: res.meta.has_more,
          cursor: res.meta.next_cursor,
          failed: res.meta.failed ?? 0,
        })
      },
      (e) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setFailedKey(key)
      }
    )
    return () => ctl.abort()
  }, [live, filter, dq, key])

  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])
  const apiRows = React.useMemo(() => (data ? data.rows.map(toEntry) : []), [data])

  const more = React.useCallback(async (): Promise<number | null> => {
    if (!live) {
      const add = Math.min(MORE, mockRows.length - shown)
      setMockShown({ key: mockKey, n: shown + MORE })
      return add
    }
    if (!data || moving.current || data.cursor === null) return 0
    moving.current = true
    try {
      const res = await listAudit({ filter, q: dq }, { cursor: data.cursor, limit: MORE })
      const seen = new Set(data.rows.map((r) => r.id))
      const fresh = res.data.filter((r) => !seen.has(r.id))
      setData((d) => (d && d.key === data.key ? { ...d, rows: [...d.rows, ...fresh], hasMore: res.meta.has_more, cursor: res.meta.next_cursor } : d))
      return fresh.length
    } catch {
      return null
    } finally {
      moving.current = false
    }
  }, [live, data, filter, dq, mockRows.length, shown, mockKey])

  const exportCsv = React.useCallback(async (): Promise<boolean> => {
    if (!live) {
      saveBlob(
        csvBlob(
          ["Time", "Who", "What", "Where", "IP", "Type"],
          mockRows.map((e) => [e.at.replace("T", " "), e.who.en, e.what.en, whereText(e.where), e.ip, e.kind])
        ),
        `audit-log-${SET_TODAY}.csv`
      )
      // The export itself is logged.
      writeAudit({ kind: "export", what: { en: `Exported the audit log · ${mockRows.length} rows`, ar: `صدّر سجل التغييرات · ${mockRows.length} سطر` }, where: "audit" })
      return true
    }
    try {
      const file = await exportAudit({ filter, q: dq })
      saveBlob(file, `audit-log-${clinicToday()}.csv`)
      // The API wrote the export row: read the list again so it shows.
      reload()
      return true
    } catch {
      return false
    }
  }, [live, mockRows, filter, dq, reload, whereText])

  if (!live) {
    return {
      rows: mockRows.slice(0, shown),
      total: mockRows.length,
      totalCapped: false,
      hasMore: shown < mockRows.length,
      failed: mockLog.filter((e) => e.kind === "failed").length,
      state: "ready",
      busy: false,
      reload,
      more,
      exportCsv,
      live: false,
    }
  }

  return {
    rows: apiRows,
    total: data?.total ?? 0,
    totalCapped: data?.capped ?? false,
    hasMore: data?.hasMore ?? false,
    failed: data?.failed ?? 0,
    state: failedKey === key ? "error" : data ? "ready" : "loading",
    busy: !!data && data.key !== key && failedKey !== key,
    reload,
    more,
    exportCsv,
    live: true,
  }
}
