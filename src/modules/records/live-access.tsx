"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ACCESS_FILTERS, ApiError, exportAccessEvents, listAccessEvents, type ApiAccessCounts, type ApiAccessEvent, type ApiAccessFilter, type ApiAccessList, type ApiAccessQuery } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FlagBadge, InitialsAvatar } from "./parts"

/*
 * Records > Access log on the API (REC-14). The same screen as the sample list in access.tsx: the server filters, searches, counts and
 * pages (5 a page, unreviewed break-the-glass rows first, then the newest). Search waits 150 ms after the last key. "Show more" reads
 * the next server page and adds it below. The log is read-only: a review is stored beside an event, nothing here edits or removes one.
 */

const FILTERS_COMPACT: ApiAccessFilter[] = ["flagged", "today", "restricted"]
const PAGE = 5
const SEARCH_WAIT_MS = 150
const ZONE = "Asia/Riyadh"

const useHolds = (name: string) => React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)

/** What the header's Export needs to know about the list: the filter and search in view, and how many rows match. */
export type AccessView = ApiAccessQuery & { total: number }

/** The Riyadh day ("2026-11-23") and clock ("09:58") of a UTC instant. */
export function riyadhParts(iso: string): { day: string; time: string } {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}

const initialsOf = (name: string) =>
  name
    .replace(/^(Dr\.?|د\.)\s*/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

type Loaded = { key: string; rows: ApiAccessEvent[]; meta: ApiAccessList["meta"]; page: number }

function useAccessList(view: ApiAccessQuery) {
  const tl = useTranslations("records.access.live")
  const key = `${view.filter ?? ""}|${view.q}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listAccessEvents(view, 1, PAGE, ctl.signal)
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
    listAccessEvents(view, loaded.page + 1, PAGE)
      .then((res) =>
        setLoaded((cur) => {
          if (!cur || cur.key !== key) return cur
          const seen = new Set(cur.rows.map((r) => r.id))
          return { ...cur, rows: [...cur.rows, ...res.data.filter((r) => !seen.has(r.id))], meta: res.meta, page: res.meta.page }
        })
      )
      .catch(() => toast.error(tl("loadFailed"), { description: tl("loadFailedText"), retry: again }))
      .finally(() => setLoadingMore(false))
  }, [loaded, key, loadingMore, view, tl])

  const current = loaded && loaded.key === key ? loaded : null
  return {
    rows: current?.rows ?? null,
    meta: current?.meta ?? loaded?.meta ?? null,
    failed: failedKey === key,
    loadingMore,
    more,
    reload: () => {
      setFailedKey(null)
      setAttempt((n) => n + 1)
    },
  }
}

/** The "did" column: "Opened file", "Printed 18 pages", "Exported results", "Break the glass"; an export of the log itself says so. */
function useDid() {
  const t = useTranslations("records.did")
  const ta = useTranslations("records.access")
  return (e: ApiAccessEvent) => (e.action === "export" && !e.patient ? ta("exportedLog") : e.action === "print" && e.pages ? t("printPages", { n: e.pages }) : t(e.action))
}

export function useAccessText() {
  const locale = useLocale()
  const t = useTranslations("records.access")
  const tr = useTranslations("records.restriction")
  const tw = useTranslations("records.when")
  const dates = useDates()
  const now = new Date()
  const today = riyadhParts(now.toISOString()).day
  const yesterday = riyadhParts(new Date(now.getTime() - 24 * 3600 * 1000).toISOString()).day
  const ar = locale === "ar"
  return {
    name: (e: ApiAccessEvent) => (e.user ? (ar ? e.user.name_ar : e.user.name_en) : ""),
    role: (e: ApiAccessEvent) => (e.role ? (ar ? e.role.name_ar : e.role.name_en) : ""),
    initials: (e: ApiAccessEvent) => initialsOf(e.user?.name_en ?? ""),
    patient: (e: ApiAccessEvent) => {
      if (!e.patient) return t("theLog")
      const name = ar ? e.patient.name_ar : e.patient.name_en
      return e.patient.vip ? `${name} · ${tr("vip")}` : name
    },
    why: (e: ApiAccessEvent) => (ar ? e.why_ar : e.why_en),
    time: (iso: string, short?: boolean) => {
      const p = riyadhParts(iso)
      if (p.day === today) return p.time
      return short && p.day === yesterday ? tw("yesterday") : dates.dayMonth(p.day)
    },
    isToday: (iso: string) => riyadhParts(iso).day === today,
  }
}

export function LiveAccessList({
  onReview,
  onView,
  changed,
}: {
  onReview: (row: ApiAccessEvent) => void
  onView?: (view: AccessView | null) => void
  /** Bumped when a review was saved or a file was exported elsewhere on the page: the list is read again. */
  changed: number
}) {
  const t = useTranslations("records.access")
  const tl = useTranslations("records.access.live")
  const tc = useTranslations("common.actions")
  const canReview = useHolds("records.access.approve")
  const [filter, setFilter] = React.useState<ApiAccessFilter>("flagged")
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const view = React.useMemo<ApiAccessQuery>(() => ({ filter, q }), [filter, q])
  const data = useAccessList(view)
  const { reload } = data
  const [handled, setHandled] = React.useState(changed)
  if (changed !== handled) {
    setHandled(changed)
    reload()
  }

  const counts: ApiAccessCounts | undefined = data.meta?.counts
  const shown = data.rows?.length ?? 0
  const total = data.rows && data.meta ? Math.max(data.meta.total, shown) : 0
  React.useEffect(() => onView?.(data.rows ? { filter, q, total } : null), [onView, data.rows, filter, q, total])
  const label = (f: ApiAccessFilter) => (f === "flagged" ? t("filter.flagged", { n: counts?.flagged ?? 0 }) : f === "today" ? t("filter.today", { n: counts?.today ?? 0 }) : t(`filter.${f}`))
  const filtered = q !== ""

  return (
    <section aria-labelledby="rec-access" className="@container/ax flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/ax:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-access" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="flex flex-col gap-2 @4xl/ax:flex-row @4xl/ax:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          maxLength={100}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/ax:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/ax:ms-auto @4xl/ax:flex *:h-6"
          options={ACCESS_FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "flagged"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/ax:hidden"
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
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonRow key={i} cells={[60, 120, 110, 90]} className="border-b last:border-0" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon="shield-tick"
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
                }}
              >
                {tl("clearSearch")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <LiveAccessTable rows={data.rows} onReview={onReview} canReview={canReview} />
          <LiveAccessCards rows={data.rows} onReview={onReview} canReview={canReview} />
          <footer className="flex items-center gap-3">
            <span className="hidden flex-1 text-xs text-muted-foreground @4xl/ax:block" aria-live="polite">
              {filter === "today" ? t("showingToday", { shown, total }) : t("showing", { shown, total })}
            </span>
            {shown < total && (
              <Button variant="outline" size="sm" className="w-full @4xl/ax:w-auto" onClick={data.more} disabled={data.loadingMore}>
                {t("showMore")}
              </Button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}

/** Review on a flagged row nobody has reviewed (the privacy officer); after the review the outcome shows. */
function ReviewCell({ e, onReview, canReview }: { e: ApiAccessEvent; onReview: (row: ApiAccessEvent) => void; canReview: boolean }) {
  const t = useTranslations("records.access")
  if (e.flag === "normal") return null
  if (e.review) return <span className="text-xs text-muted-foreground">{t(`reviewed.${e.review.outcome}`)}</span>
  if (!canReview) return null
  return (
    <Button size="sm" variant="outline" onClick={() => onReview(e)}>
      {t("review")}
    </Button>
  )
}

function LiveAccessTable({ rows, onReview, canReview }: { rows: ApiAccessEvent[]; onReview: (row: ApiAccessEvent) => void; canReview: boolean }) {
  const t = useTranslations("records.access")
  const x = useAccessText()
  const did = useDid()
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/ax:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[84px]" />
          <col className="w-[18%]" />
          <col className="w-[16%]" />
          <col className="w-[13%]" />
          <col />
          <col className="w-[140px]" />
          <col className="w-[104px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            {(["time", "who", "patient", "did", "why", "flag"] as const).map((k) => (
              <th key={k} className={th}>
                {t(`col.${k}`)}
              </th>
            ))}
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id} className={cn("border-t", e.flag === "breakGlass" && !e.review && "bg-destructive-soft/60")}>
              <td className={cn(td, "tabular-nums", x.isToday(e.at) ? "text-xs" : "text-sm")}>{x.time(e.at)}</td>
              <td className={td}>
                <span className="flex min-w-0 items-center gap-2.5">
                  <InitialsAvatar initials={x.initials(e)} />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm text-foreground">{x.name(e)}</span>
                    <span className="truncate text-xs text-muted-foreground">{x.role(e)}</span>
                  </span>
                </span>
              </td>
              <td className={cn(td, "text-foreground")}>{x.patient(e)}</td>
              <td className={cn(td, "text-foreground")}>{did(e)}</td>
              <td className={cn(td, "truncate text-muted-foreground")} title={x.why(e)}>
                {x.why(e)}
              </td>
              <td className={td}>
                <FlagBadge flag={e.flag} className={e.flag === "breakGlass" && !e.review ? "bg-transparent px-0.5" : undefined} />
              </td>
              <td className={cn(td, "text-end")}>
                <ReviewCell e={e} onReview={onReview} canReview={canReview} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="sr-only">{t("readOnly")}</span>
    </div>
  )
}

/** Compact: who, "02:14 · Break the glass · Turki Al-Saud · VIP"; ordinary rows have no action, flagged ones show Review. */
function LiveAccessCards({ rows, onReview, canReview }: { rows: ApiAccessEvent[]; onReview: (row: ApiAccessEvent) => void; canReview: boolean }) {
  const x = useAccessText()
  const did = useDid()
  return (
    <ul className="flex flex-col @4xl/ax:hidden">
      {rows.map((e) => (
        <li key={e.id} className="flex items-center gap-2.5 border-b py-3 last:border-b-0">
          <InitialsAvatar initials={x.initials(e)} className="self-start" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate text-sm text-foreground">{x.name(e)}</span>
            <span className="text-xs text-muted-foreground">
              {x.time(e.at, true)} · {did(e)} · {x.patient(e)}
            </span>
            {e.flag !== "normal" && <FlagBadge flag={e.flag} />}
          </div>
          <span className="self-start">
            <ReviewCell e={e} onReview={onReview} canReview={canReview} />
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Export: the rows in view as CSV, built by the server; the export itself is logged there as an event. */
export function useExportLiveLog() {
  const t = useTranslations("records.access")
  const locale = useLocale()
  const run = async (view: ApiAccessQuery, done: () => void): Promise<void> => {
    try {
      const blob = await exportAccessEvents(view, locale === "ar" ? "ar" : "en")
      saveBlob(blob, `access-log-${riyadhParts(new Date().toISOString()).day}.csv`)
      done()
      toast.success(t("exportToast"), { description: t("exportToastText") })
    } catch (e) {
      if (e instanceof ApiError && e.code === "export_too_large") toast.warning(t("live.exportTooMany"), { description: t("live.exportTooManyText") })
      else toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void run(view, done) })
    }
  }
  return run
}
