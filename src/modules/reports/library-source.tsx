"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getReportLibrary, starReport, unstarReport, type ApiLibraryCounts, type ApiLibraryFilter, type ApiLibraryReport } from "@/lib/api"
import { toast } from "@/components/ds/toast"

/**
 * The Library on the real session (REP-06): the first seven reports and the five counts in one request, the next twenty on "Show more",
 * a typed search (asked 200 ms after the last key) and the stars. The server pages, filters and counts; nothing is counted in the browser.
 */
export const LIBRARY_FIRST = 7
export const LIBRARY_NEXT = 20
const DEBOUNCE_MS = 200

export type LiveLibrary = {
  state: "loading" | "error" | "ready"
  rows: ApiLibraryReport[]
  total: number
  /** The counts of the last answer; null until the first one lands. */
  counts: ApiLibraryCounts | null
  moreBusy: boolean
  more: () => void
  star: (report: ApiLibraryReport) => void
  reload: () => void
}

type Landed = { key: string; rows: ApiLibraryReport[]; total: number } | { key: string; failed: true }

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError"

function useDebounced(value: string, ms: number) {
  const [out, setOut] = React.useState(value)
  React.useEffect(() => {
    const id = setTimeout(() => setOut(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return out
}

export function useLiveLibrary(enabled: boolean, filter: ApiLibraryFilter, query: string): LiveLibrary {
  const t = useTranslations("reports.library")
  const q = useDebounced(query.trim(), DEBOUNCE_MS)
  const [attempt, setAttempt] = React.useState(0)
  const [landed, setLanded] = React.useState<Landed | null>(null)
  const [counts, setCounts] = React.useState<ApiLibraryCounts | null>(null)
  const [moreBusy, setMoreBusy] = React.useState(false)
  const key = `${filter}|${q}|${attempt}`

  React.useEffect(() => {
    if (!enabled) return
    const ctl = new AbortController()
    getReportLibrary({ filter, q, offset: 0, per_page: LIBRARY_FIRST }, ctl.signal).then(
      (res) => {
        setCounts(res.meta.counts)
        setLanded({ key, rows: res.data, total: res.meta.total })
      },
      (e) => {
        if (!isAbort(e)) setLanded({ key, failed: true })
      }
    )
    return () => ctl.abort()
  }, [enabled, filter, q, key])

  const current = landed && landed.key === key ? landed : null
  const rows = current && "rows" in current ? current.rows : []
  const total = current && "rows" in current ? current.total : 0

  const more = React.useCallback(() => {
    if (!current || !("rows" in current) || moreBusy) return
    const offset = current.rows.length
    const run = () => {
      setMoreBusy(true)
      getReportLibrary({ filter, q, offset, per_page: LIBRARY_NEXT }).then(
        (res) => {
          setMoreBusy(false)
          setCounts(res.meta.counts)
          setLanded((p) => (p && p.key === key && "rows" in p ? { key, rows: [...p.rows, ...res.data], total: res.meta.total } : p))
          toast.info(t("moreToast", { n: res.data.length }), { description: t("moreToastText") })
        },
        () => {
          setMoreBusy(false)
          toast.error(t("moreFailed"), { description: t("failedText"), retry: run })
        }
      )
    }
    run()
  }, [current, moreBusy, filter, q, key, t])

  const star = React.useCallback(
    (report: ApiLibraryReport) => {
      const on = !report.favourite
      const run = () =>
        void (on ? starReport(report.id) : unstarReport(report.id)).then(
          (res) => {
            setCounts(res.meta.counts)
            // On the Favourites filter an un-starred report leaves the list.
            setLanded((p) => {
              if (!p || p.key !== key || !("rows" in p)) return p
              if (filter === "favourites" && !on) return { key, rows: p.rows.filter((r) => r.id !== report.id), total: Math.max(0, p.total - 1) }
              return { ...p, rows: p.rows.map((r) => (r.id === report.id ? { ...r, favourite: on } : r)) }
            })
            if (on) toast.success(t("favToast"), { description: t("favToastText") })
            else toast.info(t("unfavToast"), { description: t("unfavToastText") })
          },
          () => toast.error(t("starFailed"), { description: t("failedText"), retry: run })
        )
      run()
    },
    [filter, key, t]
  )

  const reload = React.useCallback(() => {
    setLanded(null)
    setAttempt((n) => n + 1)
  }, [])

  const state = !enabled ? "loading" : !current ? "loading" : "failed" in current ? "error" : "ready"
  return { state, rows, total, counts, moreBusy, more, star, reload }
}
