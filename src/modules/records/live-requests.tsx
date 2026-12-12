"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, REQUEST_FILTERS, listRecordsRequests, type ApiRequestCounts, type ApiRequestFilter, type ApiRequestList, type ApiRequestQuery, type ApiRequestRow } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FromChip, Latin, RequestStatusBadge, useB } from "./parts"

/*
 * Records > Requests for records on the API (REC-11). The same screen as the sample list in requests.tsx: the server filters,
 * searches, counts and pages (6 a page). Search waits 150 ms after the last key. "Show more" reads the next server page and adds
 * it below. The page of one request (REC-12) is not built, so its open control is visible and switched off.
 */

const FILTERS_COMPACT: ApiRequestFilter[] = ["open", "week", "released"]
const PAGE = 6
const SEARCH_WAIT_MS = 150

/** What happened elsewhere on the page: a request was logged (it goes to the top) or released (it leaves the open lists). */
export type RequestChange = { kind: "created" | "released"; row: ApiRequestRow; counts: ApiRequestCounts; id: number }

type Loaded = { key: string; rows: ApiRequestRow[]; meta: ApiRequestList["meta"]; page: number }

function useRequestList(view: ApiRequestQuery) {
  const tl = useTranslations("records.requests.live")
  const key = `${view.filter}|${view.q}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listRecordsRequests(view, 1, PAGE, ctl.signal)
      .then((res) => {
        setFailedKey(null)
        setLoaded({ key, rows: res.data, meta: res.meta, page: 1 })
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailedKey(key)
      })
    return () => ctl.abort()
  }, [key, attempt, view])

  const more = React.useCallback(function again() {
    if (!loaded || loaded.key !== key || loadingMore) return
    setLoadingMore(true)
    listRecordsRequests(view, loaded.page + 1, PAGE)
      .then((res) =>
        setLoaded((cur) => {
          if (!cur || cur.key !== key) return cur
          const seen = new Set(cur.rows.map((r) => r.number))
          return { ...cur, rows: [...cur.rows, ...res.data.filter((r) => !seen.has(r.number))], meta: res.meta, page: res.meta.page }
        })
      )
      .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
      .finally(() => setLoadingMore(false))
  }, [loaded, key, loadingMore, view, tl])

  /** A request logged on this page is pinned to the top of the open list; both changes read the list again for the server's numbers. */
  const [pinned, setPinned] = React.useState<ApiRequestRow | null>(null)
  const apply = React.useCallback((c: RequestChange) => {
    setPinned(c.kind === "created" ? c.row : null)
    setFailedKey(null)
    setAttempt((n) => n + 1)
  }, [])
  React.useEffect(() => {
    if (key !== "open|") setPinned(null)
  }, [key])

  const current = loaded && loaded.key === key ? loaded : null
  const rows = React.useMemo(() => {
    if (!current) return null
    if (!pinned || key !== "open|") return current.rows
    return [pinned, ...current.rows.filter((r) => r.number !== pinned.number)]
  }, [current, pinned, key])
  return {
    rows,
    meta: current?.meta ?? loaded?.meta ?? null,
    failed: failedKey === key,
    loadingMore,
    more,
    apply,
    reload: () => {
      setFailedKey(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** Due column: open → "In 3 days" / "Tomorrow" / "Today" / "2 days late"; closed → the day it was released / turned down. */
function useDueText() {
  const t = useTranslations("records.requests.due")
  const dates = useDates()
  return (r: ApiRequestRow) => {
    if (!r.open || r.due_in === null) return dates.dayMonth(r.closed_at ?? r.due_at)
    const n = r.due_in
    return n < 0 ? t("late", { n: -n }) : n === 0 ? t("today") : n === 1 ? t("tomorrow") : t("in", { n })
  }
}

/** "Asked by · purpose" of the row, the sentence the sample list shows under "What and why". */
function useWhat() {
  const t = useTranslations("records.newRequest.purposes")
  return (r: ApiRequestRow) => (r.purpose ? `${r.asked_by} · ${t(r.purpose)}` : r.asked_by)
}

function usePatientName() {
  const b = useB()
  return (r: ApiRequestRow) => (r.patient ? b({ en: r.patient.name_en, ar: r.patient.name_ar }) : "")
}

export function LiveRequestsList({ onRelease, canRelease, change }: { onRelease: (row: ApiRequestRow) => void; canRelease: boolean; change: RequestChange | null }) {
  const t = useTranslations("records.requests")
  const tl = useTranslations("records.requests.live")
  const tc = useTranslations("common.actions")
  const [filter, setFilter] = React.useState<ApiRequestFilter>("open")
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const view = React.useMemo<ApiRequestQuery>(() => ({ filter, q }), [filter, q])
  const data = useRequestList(view)
  const { apply } = data
  // A request logged or released elsewhere on the page (set during render, not in an effect: it adjusts this list's own state).
  const [handled, setHandled] = React.useState(0)
  if (change && change.id !== handled) {
    setHandled(change.id)
    // The new request shows at the top of the open list: leave the filter or the search that would hide it.
    if (change.kind === "created") {
      setFilter("open")
      setText("")
      setQ("")
    }
    apply(change)
  }

  const counts = data.meta?.counts
  const label = (f: ApiRequestFilter) => t(`filter.${f}`, { n: counts ? counts[f] : 0 })
  const shown = data.rows?.length ?? 0
  const total = data.rows && data.meta ? Math.max(data.meta.total, shown) : 0
  const filtered = filter !== "open" || q !== ""

  return (
    <section aria-labelledby="rec-reqs" className="@container/reqs flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/reqs:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-reqs" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="flex flex-col gap-2 @4xl/reqs:flex-row @4xl/reqs:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          maxLength={100}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/reqs:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/reqs:ms-auto @4xl/reqs:flex *:h-6"
          options={REQUEST_FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "open"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/reqs:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f) }))}
        />
      </div>
      {data.failed ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          className="py-12"
          actions={
            <Button variant="outline" size="sm" onClick={data.reload}>
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : !data.rows ? (
        <div className="flex flex-col" aria-busy>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonRow key={i} cells={[90, 100, 90, 72]} className="border-b last:border-0" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon="folder-open"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setText("")
                  setQ("")
                  setFilter("open")
                }}
              >
                {t("clear")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <LiveRequestsTable rows={data.rows} onRelease={onRelease} canRelease={canRelease} />
          <LiveRequestCards rows={data.rows} />
          <footer className="hidden items-center gap-3 @4xl/reqs:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {t("showing", { shown, total })}
            </span>
            {shown < total && (
              <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {shown < total && (
            <Button variant="outline" size="sm" className="w-full @4xl/reqs:hidden" onClick={data.more} disabled={data.loadingMore}>
              {t("showMoreN", { n: total - shown })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

/** The Release button of a ready request. The person who logged it cannot release it (D17): the button is off and says why. */
function ReleaseControl({ row, canRelease, onRelease }: { row: ApiRequestRow; canRelease: boolean; onRelease: (row: ApiRequestRow) => void }) {
  const t = useTranslations("records.requests")
  const tl = useTranslations("records.requests.live")
  if (row.logged_by_me) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button size="sm" disabled title={tl("releaseOther")} aria-label={`${t("release")}. ${tl("releaseOther")}`}>
          {t("release")}
        </Button>
        <span className="text-xs text-muted-foreground">{tl("loggedByYou")}</span>
      </div>
    )
  }
  return (
    <Button size="sm" onClick={() => onRelease(row)} disabled={!canRelease}>
      {t("release")}
    </Button>
  )
}

/** The page of one request is REC-12's: Open is visible and switched off, with the label "Not available yet". */
function OpenOff({ no }: { no: string }) {
  const t = useTranslations("records.requests")
  return (
    <Unavailable reason="notAvailable" align="start" className="items-end">
      <Button size="sm" variant="outline" disabled aria-label={t("openLabel", { no })}>
        {t("open")}
      </Button>
    </Unavailable>
  )
}

function LiveRequestsTable({ rows, onRelease, canRelease }: { rows: ApiRequestRow[]; onRelease: (row: ApiRequestRow) => void; canRelease: boolean }) {
  const t = useTranslations("records.requests")
  const due = useDueText()
  const what = useWhat()
  const name = usePatientName()
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/reqs:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[132px]" />
          <col className="w-[116px]" />
          <col className="w-[18%]" />
          <col />
          <col className="w-[116px]" />
          <col className="w-[168px]" />
          <col className="w-[124px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.request")}</th>
            <th className={th}>{t("col.from")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.what")}</th>
            <th className={th}>{t("col.due")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.number} className="border-t">
              <td className={cn(td, "text-xs")}>
                <Latin className="text-foreground">{r.number}</Latin>
              </td>
              <td className={td}>
                <FromChip from={r.from} />
              </td>
              <td className={cn(td, "truncate text-foreground")}>{name(r)}</td>
              <td className={cn(td, "truncate text-muted-foreground")}>{what(r)}</td>
              <td className={cn(td, "whitespace-nowrap", r.due_soon ? "text-warning-soft-foreground" : "text-foreground")}>{due(r)}</td>
              <td className={td}>
                <RequestStatusBadge status={r.status} />
              </td>
              <td className={cn(td, "text-end")}>{r.status === "ready" ? <ReleaseControl row={r} canRelease={canRelease} onRelease={onRelease} /> : <OpenOff no={r.number} />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LiveRequestCards({ rows }: { rows: ApiRequestRow[] }) {
  const t = useTranslations("records.requests")
  const tf = useTranslations("records.from")
  const ta = useTranslations("common.availability")
  const due = useDueText()
  const what = useWhat()
  const name = usePatientName()
  return (
    <ul className="flex flex-col @4xl/reqs:hidden">
      {rows.map((r) => (
        <li key={r.number} className="border-b last:border-b-0">
          <div className="flex items-center gap-2.5 py-3" aria-label={t("openLabel", { no: r.number })}>
            <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center self-start rounded-lg bg-muted text-foreground">
              <Icon name="folder-open" size={20} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{name(r)}</span>
              <span className="text-xs text-muted-foreground">
                {tf(r.from)} · {what(r)} ·{" "}
                <span className={cn(r.due_soon && "text-warning-soft-foreground")}>{r.open ? t("dueLine", { due: due(r).toLocaleLowerCase() }) : t("dueLine", { due: due(r) })}</span>
              </span>
              <RequestStatusBadge status={r.status} />
              <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}
