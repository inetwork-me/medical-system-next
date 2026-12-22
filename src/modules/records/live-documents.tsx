"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import {
  ApiError,
  DOC_KIND_FILTERS,
  listDocuments,
  type ApiDocKind,
  type ApiDocKindFilter,
  type ApiDocumentList,
  type ApiDocumentQuery,
  type ApiDocumentRow,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { DocKind } from "./data"
import { prescriptionHref, reportHref } from "./href"
import { riyadhParts } from "./live-access"
import { DocKindChip, DocStatusBadge, InitialsAvatar, Latin, useB } from "./parts"

/*
 * Records > Documents on the API (REC-09). The same screen as the sample list in documents.tsx: the server filters, searches, counts and
 * pages (7 a page). Search waits 150 ms after the last key. "Show more" reads the next server page and adds it below. A prescription opens
 * on the prescription page (it is not a document of the document page); every other row opens on the document page.
 */

const FILTERS_COMPACT: ApiDocKindFilter[] = ["all", "prescription", "sick_leave"]
const PAGE = 7
/** The compact layout opens with 6 rows, as the design shows; its "Show more" reveals the rest of what is loaded and reads the next page. */
const PAGE_COMPACT = 6
const SEARCH_WAIT_MS = 150

/** The API's kind keys are snake_case; the labels and chips of the design use camelCase. */
const KIND_KEY: Record<ApiDocKind, DocKind> = { prescription: "prescription", sick_leave: "sickLeave", report: "report", referral: "referral", discharge: "discharge" }

type Loaded = { key: string; rows: ApiDocumentRow[]; meta: ApiDocumentList["meta"]; page: number }

function useDocumentList(view: ApiDocumentQuery) {
  const tl = useTranslations("records.docs.live")
  const key = `${view.kind}|${view.q}`
  const [loaded, setLoaded] = React.useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const ctl = new AbortController()
    listDocuments(view, 1, PAGE, ctl.signal)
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
    listDocuments(view, loaded.page + 1, PAGE)
      .then((res) =>
        setLoaded((cur) => {
          if (!cur || cur.key !== key) return cur
          const seen = new Set(cur.rows.map((r) => r.no))
          return { ...cur, rows: [...cur.rows, ...res.data.filter((r) => !seen.has(r.no))], meta: res.meta, page: res.meta.page }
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

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase()

/** "Today 09:40" / "Yesterday 16:10" / "22 Nov" (the table shows the day alone before today, as the design does). */
function useWhen() {
  const dates = useDates()
  const tw = useTranslations("records.when")
  const [now] = React.useState(() => Date.now())
  const today = riyadhParts(new Date(now).toISOString()).day
  const yesterday = riyadhParts(new Date(now - 24 * 3600 * 1000).toISOString()).day
  const day = (r: ApiDocumentRow) => (r.day === today ? tw("today") : r.day === yesterday ? tw("yesterday") : dates.dayMonth(r.at))
  return {
    table: (r: ApiDocumentRow) => (r.day === today ? tw("at", { day: tw("today"), time: r.time }) : day(r)),
    card: (r: ApiDocumentRow) => (r.day === today || r.day === yesterday ? tw("at", { day: day(r), time: r.time }) : day(r)),
  }
}

/** Where a row opens: a prescription on its page, any other document on the document page; null when a prescription has no visit to open. */
export function documentHref(r: ApiDocumentRow): string | null {
  if (r.kind === "prescription") return r.visit_number ? prescriptionHref(r.visit_number, r.no) : null
  return reportHref(r.no)
}

export function LiveDocumentsList() {
  const t = useTranslations("records.docs")
  const tl = useTranslations("records.docs.live")
  const tc = useTranslations("common.actions")
  const [filter, setFilter] = React.useState<ApiDocKindFilter>("all")
  const [text, setText] = React.useState("")
  const [q, setQ] = React.useState("")
  React.useEffect(() => {
    const id = window.setTimeout(() => setQ(text.trim()), SEARCH_WAIT_MS)
    return () => window.clearTimeout(id)
  }, [text])

  const view = React.useMemo<ApiDocumentQuery>(() => ({ kind: filter, q }), [filter, q])
  const data = useDocumentList(view)
  const counts = data.meta?.counts
  const label = (f: ApiDocKindFilter) => {
    const n = counts ? counts[f] : 0
    switch (f) {
      case "all":
        return t("filter.all", { n })
      case "prescription":
        return t("filter.prescription", { n })
      case "sick_leave":
        return t("filter.sickLeave", { n })
      case "report":
        return t("filter.report", { n })
      case "referral":
        return t("filter.referral", { n })
    }
  }
  const shown = data.rows?.length ?? 0
  const total = data.rows && data.meta ? Math.max(data.meta.total, shown) : 0
  const viewKey = `${filter}|${q}`
  const [compactOpen, setCompactOpen] = React.useState<string | null>(null)
  const compactRows = data.rows && compactOpen !== viewKey ? data.rows.slice(0, PAGE_COMPACT) : (data.rows ?? [])
  const compactShown = compactRows.length
  const compactMore = () => {
    setCompactOpen(viewKey)
    if (shown < total) data.more()
  }

  return (
    <section aria-labelledby="rec-docs" className="@container/docs flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/docs:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rec-docs" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="flex flex-col gap-2 @4xl/docs:flex-row @4xl/docs:items-center">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          maxLength={100}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/docs:w-70"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/docs:ms-auto @4xl/docs:flex *:h-6"
          options={DOC_KIND_FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/docs:hidden"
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
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <SkeletonRow key={i} cells={[90, 100, 140, 120, 72]} className="border-b last:border-0" />
          ))}
        </div>
      ) : data.rows.length === 0 ? (
        <EmptyState
          icon="document-text"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setText("")
                setQ("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <LiveDocsTable rows={data.rows} />
          <LiveDocCards rows={compactRows} />
          <footer className="hidden items-center gap-3 @4xl/docs:flex">
            <span className="flex-1 text-xs text-muted-foreground" aria-live="polite">
              {t("showing", { shown, total })}
            </span>
            {shown < total && (
              <Button variant="outline" size="sm" onClick={data.more} disabled={data.loadingMore}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {compactShown < total && (
            <Button variant="outline" size="sm" className="w-full @4xl/docs:hidden" onClick={compactMore} disabled={data.loadingMore}>
              {t("showMoreN", { n: total - compactShown })}
            </Button>
          )}
        </>
      )}
    </section>
  )
}

function useNames() {
  const b = useB()
  return {
    patient: (r: ApiDocumentRow) => (r.patient ? b({ en: r.patient.name_en, ar: r.patient.name_ar }) : ""),
    details: (r: ApiDocumentRow) => b(r.details),
  }
}

/** A row's one button: it opens the document; a prescription with no visit has no page to open, so it is visible, switched off and says so. */
function OpenButton({ r }: { r: ApiDocumentRow }) {
  const t = useTranslations("records.docs")
  const href = documentHref(r)
  if (!href) {
    return (
      <Unavailable reason="notAvailable" align="start" className="items-end">
        <Button size="sm" variant="outline" disabled aria-label={t("openLabel", { no: r.no })}>
          {t("open")}
        </Button>
      </Unavailable>
    )
  }
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={href} aria-label={t("openLabel", { no: r.no })}>
        {t("open")}
      </Link>
    </Button>
  )
}

function LiveDocsTable({ rows }: { rows: ApiDocumentRow[] }) {
  const t = useTranslations("records.docs")
  const when = useWhen()
  const names = useNames()
  const th = "h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-3 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/docs:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[140px]" />
          <col className="w-[144px]" />
          <col className="w-[26%]" />
          <col />
          <col className="w-[150px]" />
          <col className="w-[88px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.document")}</th>
            <th className={th}>{t("col.type")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.details")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.no} data-flow={i === 0 ? "rc-doc-first" : undefined} className="border-t">
              <td className={td}>
                <span className="flex flex-col gap-0.5 text-xs">
                  <Latin className="text-foreground">{r.no}</Latin>
                  <span className="text-muted-foreground">{when.table(r)}</span>
                </span>
              </td>
              <td className={td}>
                <DocKindChip kind={KIND_KEY[r.kind]} />
              </td>
              <td className={td}>
                <span className="flex min-w-0 items-center gap-2.5">
                  <InitialsAvatar initials={initialsOf(r.patient?.name_en ?? "")} />
                  <span className="truncate text-foreground">{names.patient(r)}</span>
                </span>
              </td>
              <td className={cn(td, "truncate text-muted-foreground")}>{names.details(r)}</td>
              <td className={td}>
                <DocStatusBadge status={r.status} />
              </td>
              <td className={cn(td, "text-end")}>
                <OpenButton r={r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LiveDocCards({ rows }: { rows: ApiDocumentRow[] }) {
  const t = useTranslations("records.docs")
  const tk = useTranslations("records.kind")
  const ta = useTranslations("common.availability")
  const when = useWhen()
  const names = useNames()
  return (
    <ul className="flex flex-col @4xl/docs:hidden">
      {rows.map((r, i) => {
        const href = documentHref(r)
        const body = (
          <>
            <InitialsAvatar initials={initialsOf(r.patient?.name_en ?? "")} className="self-start" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm text-foreground">{names.patient(r)}</span>
              <span className="text-xs text-muted-foreground">
                {tk(KIND_KEY[r.kind])} · <Latin>{r.no}</Latin> · {when.card(r)}
              </span>
              <DocStatusBadge status={r.status} />
              {!href && <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>}
            </div>
            <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center text-foreground">
              <Icon name="arrow-right-1" size={24} />
            </span>
          </>
        )
        return (
          <li key={r.no} data-flow={i === 0 ? "rc-doc-first" : undefined} className="border-b last:border-b-0">
            {href ? (
              <Link
                href={href}
                aria-label={t("openLabel", { no: r.no })}
                className="flex items-center gap-2.5 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-2.5 py-3" aria-label={t("openLabel", { no: r.no })}>
                {body}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
