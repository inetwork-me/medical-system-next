"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import type { ApiReportSchedule } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PEOPLE, REP_TODAY, daysBetween } from "./data"
import { reportHref } from "./href"
import { lastRunOf, weekdayName } from "./library-live"
import { LIBRARY_FIRST, useLiveLibrary } from "./library-source"
import type { SavedReport } from "./library"
import type { AreaId } from "./overview-data"
import { useB } from "./parts"
import { toggleFavourite, useFavourites, useLibrary, useSchedules } from "./store"

export type LibFilter = "all" | "favourites" | "mine" | "shared" | "scheduled"
const FILTERS: LibFilter[] = ["all", "favourites", "mine", "shared", "scheduled"]
const FILTERS_COMPACT: LibFilter[] = ["all", "favourites", "mine"]
/** The sample build's first page: the design's seven, then the six v12.1 finance reports ("Showing 13 of 48"). The real session asks for seven. */
const PAGE = 13
const ME = "mansour"

const AREA_CHIP: Record<AreaId, string> = {
  operations: "bg-accent text-primary",
  finance: "bg-success-soft text-success-soft-foreground",
  clinical: "bg-info-soft text-info-soft-foreground",
  doctors: "bg-warning-soft text-warning-soft-foreground",
}

export function AreaChip({ area }: { area: AreaId }) {
  const t = useTranslations("shell.tabs.reports")
  return <span className={cn("inline-flex h-[22px] w-fit items-center rounded-full px-2.5 text-xs whitespace-nowrap", AREA_CHIP[area])}>{t(area)}</span>
}

/** "Every Sunday" / "Every month" / "Every day" (a session schedule wins over the saved one). */
export function useScheduleText() {
  const t = useTranslations("reports.library.when")
  const locale = useLocale()
  const list = useSchedules()
  return (r: SavedReport) => {
    // The schedules list is the source; a paused one isn't sending, so the report shows no schedule.
    const listed = list.find((x) => x.target === r.id)
    if (listed?.status === "paused") return undefined
    const s = listed ?? r.schedule
    if (!s) return undefined
    const freq = "freq" in s ? s.freq : s.frequency
    if (freq === "daily") return t("daily")
    if (freq === "monthly") return t("monthly")
    if (freq === "quarterly") return t("quarterly")
    const wd = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 22 + s.day, 12)))
    return t("weekly", { day: wd })
  }
}

/** The same lines from the API's schedule (a paused schedule is null there, so it reads as none). */
export function useLiveSchedule() {
  const t = useTranslations("reports.library.when")
  const locale = useLocale()
  return (s: ApiReportSchedule | null): string | undefined => {
    if (!s) return undefined
    if (s.frequency === "daily") return t("daily")
    if (s.frequency === "monthly") return t("monthly")
    if (s.frequency === "quarterly") return t("quarterly")
    return t("weekly", { day: weekdayName(s.day ?? 0, locale) })
  }
}

/** "Today 08:00" / "Yesterday" / "Yesterday 23:00" / "20 Nov" (the time only when it isn't the usual morning run). */
export function useLastRun() {
  const t = useTranslations("reports.library.when")
  const dates = useDates()
  return (iso: string) => {
    const d = daysBetween(iso.slice(0, 10), REP_TODAY)
    const time = iso.slice(11, 16)
    if (d === 0) return t("today", { time })
    if (d === 1) return time === "07:00" ? t("yesterday") : t("yesterdayAt", { time })
    return dates.dayMonth(iso)
  }
}

export const personOf = (id: string) => PEOPLE.find((p) => p.id === id)

/** Star a report in the sample build: favourite-added, or item-removed when it comes off. */
export function useStar() {
  const t = useTranslations("reports.library")
  return (id: string) => {
    const on = toggleFavourite(id)
    if (on) toast.success(t("favToast"), { description: t("favToastText") })
    else toast.info(t("unfavToast"), { description: t("unfavToastText") })
  }
}

/** One row as the table shows it, from the sample build or from the API. */
export type LibRow = {
  id: string
  name: string
  desc: string
  area: AreaId
  ownerName: string
  ownerInitials: string
  lastRun: string
  schedule: string | undefined
  favourite: boolean
}

function Star({ row, onStar }: { row: LibRow; onStar: (id: string) => void }) {
  const t = useTranslations("reports.library")
  return (
    <button
      type="button"
      onClick={() => onStar(row.id)}
      aria-pressed={row.favourite}
      aria-label={t(row.favourite ? "unstar" : "star", { name: row.name })}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Icon name="star-1" size={20} className={row.favourite ? "text-warning" : "text-muted-foreground"} />
    </button>
  )
}

type LibraryViewProps = {
  rows: LibRow[]
  total: number
  /** The five counts; a null count shows a dash while the first answer is on its way. */
  counts: Record<LibFilter, number | null>
  filter: LibFilter
  onFilter: (f: LibFilter) => void
  query: string
  onQuery: (q: string) => void
  onStar: (id: string) => void
  onMore: () => void
  moreBusy?: boolean
  state: "loading" | "error" | "ready"
  onRetry: () => void
  /** Open waits for the report page (REP-07): the button stays and is switched off (D49). */
  openOff: boolean
  firstPage: number
}

function OpenButton({ row, off }: { row: LibRow; off: boolean }) {
  const t = useTranslations("reports.library")
  if (off) {
    return (
      <UnavailableTip>
        <Button size="sm" variant="outline" disabled aria-label={t("openLabel", { name: row.name })}>
          {t("open")}
        </Button>
      </UnavailableTip>
    )
  }
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={reportHref(row.id)} aria-label={t("openLabel", { name: row.name })}>
        {t("open")}
      </Link>
    </Button>
  )
}

function LibraryView(p: LibraryViewProps) {
  const t = useTranslations("reports.library")
  const tt = useTranslations("shell.tabs.reports")
  const tc = useTranslations("common.actions")
  const tu = useTranslations("common.availability")
  const { rows, filter, state } = p
  const label = (f: LibFilter) => t(`filter.${f}`, { n: p.counts[f] ?? "–" })

  return (
    <section aria-labelledby="rep-lib" aria-busy={state === "loading"} className="@container/lib flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/lib:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rep-lib" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="flex flex-col gap-2 @4xl/lib:flex-row @4xl/lib:items-center">
        <Input type="search" value={p.query} onChange={(e) => p.onQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="@4xl/lib:w-70" />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={p.onFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/lib:ms-auto @4xl/lib:flex *:h-6"
          options={FILTERS.map((f) => ({ value: f, label: label(f) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={p.onFilter}
          aria-label={t("filter.label")}
          className="*:h-6 *:flex-1 @4xl/lib:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: label(f) }))}
        />
      </div>
      {state === "error" ? (
        <EmptyState icon="danger" title={t("error")} description={t("errorText")} actions={<Button onClick={p.onRetry}>{tc("tryAgain")}</Button>} className="py-12" />
      ) : state === "loading" ? (
        <div className="flex flex-col" role="status" aria-label={t("loading")}>
          {Array.from({ length: p.firstPage }, (_, i) => (
            <SkeletonRow key={i} cells={[110, 90, 100, 72]} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon="document-text" title={t("empty")} description={t(filter === "favourites" ? "emptyFav" : "emptyText")} className="py-12" />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @4xl/lib:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col className="w-[52px]" />
                <col />
                <col className="w-[120px]" />
                <col className="w-[200px]" />
                <col className="w-[132px]" />
                <col className="w-[132px]" />
                <col className="w-[84px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  <th className="h-10 ps-4">
                    <span className="sr-only">{t("col.favourite")}</span>
                  </th>
                  {(["report", "area", "owner", "lastRun", "schedule"] as const).map((c) => (
                    <th key={c} className="h-10 px-2 text-start text-xs font-normal text-muted-foreground">
                      {t(`col.${c}`)}
                    </th>
                  ))}
                  <th className="h-10 pe-4">
                    <span className="sr-only">{t("col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-2.5 ps-3">
                      <Star row={r} onStar={p.onStar} />
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-foreground">{r.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{r.desc}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2.5">
                      <AreaChip area={r.area} />
                    </td>
                    <td className="px-2 py-2.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span aria-hidden dir="ltr" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">
                          {r.ownerInitials}
                        </span>
                        <span className="truncate text-foreground">{r.ownerName}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-muted-foreground">{r.lastRun}</td>
                    <td className="px-2 py-2.5">{r.schedule ? <StatusBadge tone="info">{r.schedule}</StatusBadge> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="py-2.5 pe-4 text-end">
                      <OpenButton row={r} off={p.openOff} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @4xl/lib:hidden">
            {rows.map((r) => {
              const body = (
                <>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-sm text-foreground">{r.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {tt(r.area)} · {r.ownerName} · {r.lastRun}
                    </span>
                    {r.schedule && <StatusBadge tone="info">{r.schedule}</StatusBadge>}
                    {p.openOff && <span className="text-xs text-muted-foreground">{tu("notAvailable")}</span>}
                  </span>
                  {!p.openOff && <Icon name="arrow-right-1" size={24} className="shrink-0 text-foreground" />}
                </>
              )
              return (
                <li key={r.id} className="flex items-center gap-2 border-b py-3 last:border-b-0">
                  <Star row={r} onStar={p.onStar} />
                  {p.openOff ? (
                    <span data-unavailable className="flex min-w-0 flex-1 items-center gap-2">
                      {body}
                    </span>
                  ) : (
                    <Link href={reportHref(r.id)} className="flex min-w-0 flex-1 items-center gap-2 rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {body}
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
          <footer className="flex items-center gap-3">
            <span className="hidden flex-1 text-xs text-muted-foreground @4xl/lib:block" aria-live="polite">
              {t("showing", { shown: rows.length, total: p.total })}
            </span>
            {rows.length < p.total && (
              <Button variant="outline" size="sm" className="w-full @4xl/lib:w-auto" onClick={p.onMore} disabled={p.moreBusy}>
                {t("showMore")}
              </Button>
            )}
          </footer>
        </>
      )}
    </section>
  )
}

/**
 * Widget / Rep Library: "Report library · Saved reports you can open, schedule or share", search, filter (All · Favourites ·
 * Mine · Shared with me · Scheduled), table star · Report (name + one line) · Area chip · Owner · Last run · Schedule badge ·
 * Open, "Showing 7 of 42 reports" + Show more. Compact: 3 filters, rows "Operations · Nora Al-Fahad · Today 08:00".
 * On the real session the server pages, filters and counts (REP-06); in the sample build the design's reports do.
 */
export function LibraryList() {
  return useAuthMode() === "api" ? <LiveLibraryList /> : <SampleLibraryList />
}

function LiveLibraryList() {
  const t = useTranslations("reports.library.when")
  const locale = useLocale()
  const dates = useDates()
  const sched = useLiveSchedule()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<LibFilter>("all")
  const lib = useLiveLibrary(true, filter, query)

  const lastRun = (iso: string | null) => {
    if (!iso) return "—"
    const w = lastRunOf(iso)
    if (w.kind === "today") return t("today", { time: w.time })
    if (w.kind === "yesterday") return t("yesterdayAt", { time: w.time })
    return dates.dayMonth(iso)
  }
  const rows: LibRow[] = lib.rows.map((r) => ({
    id: String(r.id),
    name: locale === "ar" ? r.name.ar : r.name.en,
    desc: locale === "ar" ? r.description.ar : r.description.en,
    area: r.area,
    ownerName: r.owner?.name ?? "",
    ownerInitials: r.owner?.initials ?? "",
    lastRun: lastRun(r.last_run_at),
    schedule: sched(r.schedule),
    favourite: r.favourite,
  }))

  return (
    <LibraryView
      rows={rows}
      total={lib.total}
      counts={lib.counts ?? { all: null, favourites: null, mine: null, shared: null, scheduled: null }}
      filter={filter}
      onFilter={setFilter}
      query={query}
      onQuery={setQuery}
      onStar={(id) => {
        const r = lib.rows.find((x) => String(x.id) === id)
        if (r) lib.star(r)
      }}
      onMore={lib.more}
      moreBusy={lib.moreBusy}
      state={lib.state}
      onRetry={lib.reload}
      openOff
      firstPage={LIBRARY_FIRST}
    />
  )
}

function SampleLibraryList() {
  const t = useTranslations("reports.library")
  const b = useB()
  const favs = useFavourites()
  const LIBRARY = useLibrary()
  const sched = useScheduleText()
  const lastRun = useLastRun()
  const star = useStar()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<LibFilter>("all")
  const [extra, setExtra] = React.useState(0)
  const [key, setKey] = React.useState("")
  const k = `${filter}|${query.trim()}`
  if (k !== key) {
    setKey(k)
    setExtra(0)
  }
  const inFilter = (r: SavedReport, f: LibFilter) =>
    f === "all" || (f === "favourites" ? favs.includes(r.id) : f === "mine" ? r.owner === ME : f === "shared" ? !!r.sharedWithMe : !!sched(r))
  const count = (f: LibFilter) => LIBRARY.filter((r) => inFilter(r, f)).length
  const q = query.trim().toLowerCase()
  const found = LIBRARY.filter((r) => inFilter(r, filter) && (!q || r.name.en.toLowerCase().includes(q) || r.name.ar.includes(query.trim()) || r.desc.en.toLowerCase().includes(q)))
  const shown = Math.min(PAGE + extra, found.length)
  const more = () => {
    const n = Math.min(20, found.length - shown)
    setExtra((e) => e + 20)
    toast.info(t("moreToast", { n }), { description: t("moreToastText") })
  }
  const rows: LibRow[] = found.slice(0, shown).map((r) => {
    const o = personOf(r.owner)
    return { id: r.id, name: b(r.name), desc: b(r.desc), area: r.area, ownerName: o ? b(o.name) : "", ownerInitials: o?.initials ?? "", lastRun: lastRun(r.lastRun), schedule: sched(r), favourite: favs.includes(r.id) }
  })

  return (
    <LibraryView
      rows={rows}
      total={found.length}
      counts={{ all: count("all"), favourites: count("favourites"), mine: count("mine"), shared: count("shared"), scheduled: count("scheduled") }}
      filter={filter}
      onFilter={setFilter}
      query={query}
      onQuery={setQuery}
      onStar={star}
      onMore={more}
      state="ready"
      onRetry={() => {}}
      openOff={false}
      firstPage={PAGE}
    />
  )
}
