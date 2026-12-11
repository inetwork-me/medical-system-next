"use client"

import * as React from "react"

import { ApiError, getSchedules, type ApiSchedulesPage } from "@/lib/api"

/** Puts the pages one after the other; a doctor that moved to a later page between two reads is listed once. */
function join(pages: ApiSchedulesPage[]): ApiSchedulesPage {
  const seen = new Set<number>()
  const data = pages.flatMap((p) => p.data).filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
  return { data, meta: pages[pages.length - 1].meta }
}

/**
 * The Doctor schedules page on the API: the doctors one page at a time (D84: Show more adds the next page), each with the week's hours,
 * time off and today's load. `reload` reads again every page already shown after the person's own change (a saved or taken-back time
 * off), so a row from a later page stays on screen and fresh; the answer stays on screen while it loads.
 */
export function useSchedules() {
  const [pages, setPages] = React.useState<ApiSchedulesPage[]>([])
  const [failed, setFailed] = React.useState(false)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  const shown = React.useRef(1)

  React.useEffect(() => {
    const ctl = new AbortController()
    Promise.all(Array.from({ length: shown.current }, (_, i) => getSchedules(i + 1, ctl.signal))).then(
      (res) => {
        setPages(res)
        setFailed(false)
      },
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [tick])

  const reload = React.useCallback(() => {
    setFailed(false)
    setTick((n) => n + 1)
  }, [])

  const page = React.useMemo(() => (pages.length > 0 ? join(pages) : null), [pages])
  const hasMore = !!page && page.meta.page < page.meta.last_page

  const more = React.useCallback(() => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    setMoreFailed(false)
    getSchedules(shown.current + 1).then(
      (res) => {
        shown.current += 1
        setPages((p) => [...p, res])
        setLoadingMore(false)
      },
      (e: unknown) => {
        if (!(e instanceof ApiError && e.status === 401)) setMoreFailed(true)
        setLoadingMore(false)
      }
    )
  }, [loadingMore, hasMore])

  return { page, failed, reload, hasMore, more, loadingMore, moreFailed }
}
