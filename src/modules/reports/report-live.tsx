"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { getSavedReport, type ApiSavedReportPage, type ApiSavedRow, type ApiSavedShare } from "@/lib/api"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { ReportFilters } from "./data"
import { ExportDialog, type ExportContent } from "./export-dialog"
import { FiltersBar } from "./filters"
import { LIBRARY_HREF, builderHref } from "./href"
import { SHARE_ROLES } from "./library"
import { useLiveSchedule } from "./library-list"
import { lastRunOf } from "./library-live"
import { MEASURES, SOURCES, toneOf, type Measure, type MeasureId } from "./measures"
import { useChange, useNumbers, usePeriodText } from "./parts"
import { failureOf } from "./report-failure"
import { Kv, SideCard, Tile, drillHrefOf } from "./report-page"
import { groupOfRole, reportIdOf } from "./saved-report-live"
import { LiveScheduleDialog } from "./schedule-live-dialog"
import { LiveShareDialog } from "./share-live"
import { openFilters, useFilters, useFiltersPicked } from "./store"

/* ------------------------------------------------------------------ data */

type Live = { state: "loading" | "error" | "missing" | "denied" | "ready"; data: ApiSavedReportPage | null; reload: () => void }

/**
 * One GET per filter change fills the whole page; the last answer stays on screen while the next one loads. Until the user picks
 * filters none are sent (`f` null): the report opens with the ones it was saved with, and the Filters bar shows what the API answered.
 */
function useSavedReport(id: number | null, scope: string, f: ReportFilters | null): Live {
  const [attempt, setAttempt] = React.useState(0)
  const key = JSON.stringify([id, f && [f.from, f.to, f.period, f.compare, f.branch, f.clinic, f.doctor, f.payer], attempt])
  const [got, setGot] = React.useState<{ key: string; data: ApiSavedReportPage } | { key: string; failed: "error" | "missing" | "denied" } | null>(null)

  React.useEffect(() => {
    if (id === null) return
    const ctl = new AbortController()
    getSavedReport(id, f, ctl.signal).then(
      (res) => {
        if (!f) openFilters(scope, res.data.filters)
        setGot({ key, data: res.data })
      },
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setGot({ key, failed: failureOf(e) })
      }
    )
    return () => ctl.abort()
    // The key stands for the id and every filter value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Asks again and keeps the last answer on screen meanwhile (after an error the page shows the skeleton).
  const reload = React.useCallback(() => setAttempt((n) => n + 1), [])

  if (id === null) return { state: "missing", data: null, reload }
  if (got && got.key === key && "failed" in got) return { state: got.failed, data: null, reload }
  if (got && "data" in got && got.data.report.id === id) return { state: got.key === key ? "ready" : "loading", data: got.data, reload }
  return { state: "loading", data: null, reload }
}

/* ------------------------------------------------------------------ helpers */

const measureOf = (id: string): Measure | undefined => (id in MEASURES ? MEASURES[id as MeasureId] : undefined)

/** A figure in the measure's unit. */
function useFigure() {
  const n = useNumbers()
  const t = useTranslations("reports.units")
  return (m: Measure | undefined, v: number) => {
    const u = m?.unit ?? "count"
    if (u === "percent") return n.percent(v)
    if (u === "minutes") return t("minutes", { n: v })
    if (u === "hours") return t("hours", { n: v.toFixed(1) })
    if (u === "sar") return n.money(v)
    if (u === "stars") return v.toFixed(1)
    return n.count(v)
  }
}

/** What the grey number is: the month before for "this month", else the same number of days just before; null without a comparison. */
function useBeforeLabel() {
  const t = useTranslations("reports.viewer.live")
  const p = usePeriodText()
  return (d: ApiSavedReportPage, f: ReportFilters): string | null => {
    if (!d.period.compare) return null
    if (d.period.whole_month) return p.monthBefore(f)
    return t("daysBefore", { n: (Date.parse(d.period.to) - Date.parse(d.period.from)) / 86_400_000 + 1 })
  }
}

/** "Today 10:00" / "Yesterday 23:00" / "20 Dec", in Riyadh time. */
function useWhen() {
  const t = useTranslations("reports.library.when")
  const dates = useDates()
  return (iso: string | null) => {
    if (!iso) return "—"
    const w = lastRunOf(iso)
    if (w.kind === "today") return t("today", { time: w.time })
    if (w.kind === "yesterday") return t("yesterdayAt", { time: w.time })
    return dates.dayMonth(iso)
  }
}

const label = (x: { en: string; ar: string }, locale: string) => (locale === "ar" ? x.ar : x.en)

/* ------------------------------------------------------------------ main column */

function NoFigure({ text }: { text: string }) {
  return (
    <span title={text}>
      <span aria-hidden>—</span>
      <span className="sr-only">{text}</span>
    </span>
  )
}

function LiveViewer({ d, f }: { d: ApiSavedReportPage; f: ReportFilters }) {
  const t = useTranslations("reports.viewer")
  const tl = useTranslations("reports.viewer.live")
  const tu = useTranslations("common.availability")
  const locale = useLocale()
  const n = useNumbers()
  const figure = useFigure()
  const change = useChange()
  const p = usePeriodText()
  const before = useBeforeLabel()(d, f)
  const r = d.report
  const m = measureOf(r.measure)
  const group = t.has(`group.${r.group_by}` as never) ? t(`group.${r.group_by}` as never) : r.group_by
  const name = m ? label(m.name, locale) : r.measure

  if (!d.available || !m) {
    return (
      <div className="rounded-xl border bg-card">
        <EmptyState icon="chart-2" title={tu("notAvailable")} description={tl("notReadyText")} className="py-16" />
      </div>
    )
  }

  const rows = d.rows
  const total = d.total
  const big = d.biggest ? rows.find((x) => x.key === d.biggest!.key) : undefined
  const max = Math.max(1, ...rows.map((x) => Math.max(x.now, x.before ?? 0))) * 1.05
  const hasBase = rows[0]?.base !== undefined
  const kind = m.unit === "percent" ? "points" : "abs"
  const sub = (v: number | null | undefined) => (!before ? p.compare(f) : v === null || v === undefined ? tl("noBefore") : t("inMonth", { value: figure(m, v), month: before }))

  const tiles: React.ReactNode[] = [
    <Tile key="m" icon="chart-2" label={name} value={total?.now != null ? <bdi dir="ltr">{figure(m, total.now)}</bdi> : "—"} sub={sub(total?.before)} />,
  ]
  if (d.extra) {
    tiles.push(<Tile key="v" icon="people" label={t("missed")} value={n.count(d.extra.missed)} sub={t("ofBooked", { n: n.count(d.extra.booked) })} />)
    // The summary keeps no fee for a missed booking yet: the tile says so instead of an estimate.
    tiles.push(<Tile key="r" icon="money-recive" label={t("revenueMissed")} value={d.extra.revenue_missed != null ? n.money(d.extra.revenue_missed) : tu("notAvailable")} sub={t("estimated")} />)
  }

  const count = (m.unit ?? "count") === "count"
  const changeOf = (x: ApiSavedRow) => (x.before === null ? null : change(m.id, x.now, x.before, kind, count ? { format: n.count } : m.unit === "sar" ? { format: n.money } : undefined))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className={cn("grid gap-3", tiles.length === 3 ? "md:grid-cols-3" : tiles.length === 2 ? "md:grid-cols-2" : "")}>{tiles}</div>
      {big && d.biggest && (
        <div role="note" className="flex items-start gap-2 rounded-xl bg-warning-soft p-4 text-warning-soft-foreground">
          <Icon name="lamp-on" size={20} className="shrink-0" />
          <span className="flex flex-col gap-1">
            <span className="text-sm">{t(d.biggest.to > d.biggest.from ? "bigUp" : "bigDown", { group: label(big.label, locale), from: figure(m, d.biggest.from), to: figure(m, d.biggest.to) })}</span>
          </span>
        </div>
      )}
      <section data-flow="rp-report-chart" aria-labelledby="rv-chart" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <header className="flex flex-col gap-1">
          <h2 id="rv-chart" className="text-lg font-semibold text-foreground">
            {t("chartTitle", { measure: name, group })}
          </h2>
          <p className="text-xs text-muted-foreground">{before ? tl("chartText", { range: p.range(f), before }) : p.range(f)}</p>
        </header>
        {rows.length === 0 ? (
          <EmptyState icon="chart-2" title={tl("empty")} description={tl("emptyText")} className="py-10" />
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((x) => {
              const tone = toneOf(m.id, x.now)
              return (
                <li key={x.key} className="flex flex-col gap-2">
                  <span className="flex items-baseline gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate text-foreground">{label(x.label, locale)}</span>
                    {x.before !== null && before && (
                      <bdi dir="ltr" className="text-xs text-muted-foreground tabular-nums" aria-label={t("beforeLabel", { month: before, value: figure(m, x.before) })}>
                        {figure(m, x.before)}
                      </bdi>
                    )}
                    <bdi dir="ltr" className={cn("tabular-nums", tone === "destructive" ? "text-destructive" : "text-foreground")}>
                      {figure(m, x.now)}
                    </bdi>
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span className={cn("block h-full rounded-full", tone === "destructive" ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.max(0, (x.now / max) * 100)}%` }} />
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {rows.length > 0 && (
        <section aria-labelledby="rv-table" className="@container/rv flex flex-col gap-4 rounded-xl border bg-card p-5">
          <header className="flex flex-col gap-1">
            <h2 id="rv-table" className="text-lg font-semibold text-foreground">
              {t("tableTitle", { group })}
            </h2>
            <p className="text-xs text-muted-foreground">{r.drill === "none" ? t("tableTextNoDrill") : t(`tableText.${r.drill}`)}</p>
          </header>
          <div className="hidden overflow-hidden rounded-lg border @2xl/rv:block">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="h-10 ps-4 text-start text-xs font-normal text-muted-foreground first-letter:uppercase">{group}</th>
                  {hasBase && <th className="h-10 px-2 text-start text-xs font-normal text-muted-foreground">{t("col.booked")}</th>}
                  {hasBase && <th className="h-10 px-2 text-start text-xs font-normal text-muted-foreground">{t("col.count")}</th>}
                  <th className="h-10 px-2 text-start text-xs font-normal text-muted-foreground">{t("col.rate")}</th>
                  <th className="h-10 px-2 text-start text-xs font-normal text-muted-foreground">{before ? t("col.vs", { month: before }) : p.compare(f)}</th>
                  <th className="h-10 pe-4">
                    <span className="sr-only">{t("col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => {
                  const tone = toneOf(m.id, x.now)
                  const c = changeOf(x)
                  const href = drillHrefOf(r.drill, x.label)
                  return (
                    <tr key={x.key} className="border-t">
                      <td className="py-3 ps-4 text-foreground">{label(x.label, locale)}</td>
                      {hasBase && <td className="px-2 py-3 tabular-nums">{n.count(x.base ?? 0)}</td>}
                      {hasBase && <td className="px-2 py-3 tabular-nums">{n.count(x.count ?? 0)}</td>}
                      <td className={cn("px-2 py-3 tabular-nums", tone === "destructive" && "text-destructive")}>
                        <bdi dir="ltr">{figure(m, x.now)}</bdi>
                      </td>
                      <td className="px-2 py-3">
                        {c ? (
                          <StatusBadge tone={c.tone}>
                            <span dir="ltr">{c.text}</span>
                          </StatusBadge>
                        ) : (
                          <NoFigure text={before ? tl("noBefore") : p.compare(f)} />
                        )}
                      </td>
                      <td className="py-3 pe-4 text-end">
                        {href && (
                          <Button size="sm" variant="outline" asChild>
                            <Link href={href} aria-label={t("openLabel", { group: label(x.label, locale) })}>
                              {t("open")}
                            </Link>
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @2xl/rv:hidden">
            {rows.map((x) => {
              const c = changeOf(x)
              const href = drillHrefOf(r.drill, x.label)
              const body = (
                <>
                  <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center self-start rounded-lg bg-muted text-foreground">
                    <Icon name={r.group_by === "clinic" ? "hospital" : "chart-2"} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-sm text-foreground">{label(x.label, locale)}</span>
                    <span className="text-xs text-muted-foreground">
                      {hasBase ? t("lineBooked", { count: n.count(x.count ?? 0), base: n.count(x.base ?? 0), value: figure(m, x.now) }) : figure(m, x.now)}
                    </span>
                    {c && before && (
                      <StatusBadge tone={c.tone}>
                        <span>{t("vsLine", { change: c.text, month: before })}</span>
                      </StatusBadge>
                    )}
                  </span>
                </>
              )
              return (
                <li key={x.key} className="border-b last:border-b-0">
                  {href ? (
                    <Link href={href} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {body}
                      <Icon name="arrow-right-1" size={24} className="shrink-0 text-foreground" />
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 py-3">{body}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ side */

/** The fixed group's name for a role share (the dialog's four groups), else the API's name. */
function shareName(s: ApiSavedShare, locale: string): string {
  if (s.kind === "role") {
    const g = groupOfRole(s.target)
    const fixed = g ? SHARE_ROLES.find((x) => x.id === g) : undefined
    if (fixed) return label(fixed.name, locale)
  }
  return label(s.name, locale)
}

function LiveSide({ d, onShare, onSchedule }: { d: ApiSavedReportPage; onShare?: () => void; onSchedule?: () => void }) {
  const t = useTranslations("reports.viewer")
  const tl = useTranslations("reports.viewer.live")
  const ts = useTranslations("reports.share")
  const tv = useTranslations("reports.save")
  const tu = useTranslations("common.availability")
  const locale = useLocale()
  const sched = useLiveSchedule()
  const when = useWhen()
  const r = d.report
  const m = measureOf(r.measure)
  const source = SOURCES.find((x) => x.id === r.source)
  const all = t.has(`all.${r.group_by}` as never) ? t(`all.${r.group_by}` as never) : r.group_by
  const refreshed = d.about.refreshed_at ? `${when(d.about.refreshed_at)}${d.about.rhythm === "opened" ? ` · ${tl("opened")}` : ""}` : "—"
  const sending = sched(d.schedule)

  const sharedRows: [string, string][] = d.shares.map((s) => [shareName(s, locale), s.access === "edit" ? ts("canEditPlural") : ts("canViewPlural")])
  // Team and everyone open the report without a share of their own, so they come first.
  if (d.report.visibility !== "me") sharedRows.unshift([tv(d.report.visibility), ts("canViewPlural")])

  return (
    <div className="flex flex-col gap-4">
      <SideCard id="rv-about" title={t("about")}>
        <Kv
          rows={[
            [t("data"), `${source ? label(source.name, locale) : r.source} · ${all}`],
            [t("owner"), r.owner?.name ?? ""],
            [t("refreshed"), refreshed],
            ...(m ? ([[label(m.ruleLabel, locale), label(m.rule, locale)]] as [string, string][]) : []),
          ]}
        />
      </SideCard>
      <SideCard
        id="rv-email"
        title={t("email")}
        // The time and the people are for those who may see the schedules; everyone else reads "Every Sunday".
        text={sending ? (d.schedule?.time ? t("emailWhen", { when: sending, time: d.schedule.time, format: d.schedule.format === "xlsx" ? "Excel" : "PDF" }) : sending) : t("notScheduled")}
        end={
          onSchedule && (
            <Button variant="outline" size="sm" onClick={onSchedule}>
              <Icon name={sending ? "edit-2" : "add"} size={18} />
              {sending ? t("edit") : t("scheduleShort")}
            </Button>
          )
        }
      >
        {!!d.schedule?.recipients?.length && (
          <ul className="flex flex-col gap-3">
            {d.schedule.recipients.map((x) => (
              <li key={x.id} className="flex items-center gap-3">
                <span aria-hidden dir="ltr" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">
                  {x.initials}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm text-foreground">{x.name}</span>
                  {x.role && <span className="truncate text-xs text-muted-foreground">{label(x.role, locale)}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{tu("thirdParty")}</p>
      </SideCard>
      <SideCard
        id="rv-shared"
        title={t("shared")}
        text={t("sharedText")}
        end={
          onShare && (
            <Button variant="outline" size="sm" onClick={onShare}>
              <Icon name="share" size={18} />
              {t("share")}
            </Button>
          )
        }
      >
        {sharedRows.length ? (
          <Kv rows={sharedRows} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("notShared")}</p>
        )}
      </SideCard>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

function Loading() {
  return (
    <div className="grid gap-4 @[66rem]/rp:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rp:items-start @[66rem]/rp:gap-6" aria-busy="true">
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
    </div>
  )
}

/**
 * Report on the real session (REP-07): the saved report from the API for the Filters bar's values. Edit opens the builder (REP-08);
 * Schedule opens the schedule dialog (REP-09). Edit, Share, Export and Schedule follow the API's `can`.
 */
export function LiveReportPage() {
  const t = useTranslations("reports.viewer")
  const tl = useTranslations("reports.viewer.live")
  const tc = useTranslations("common.actions")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.reports")
  const tf = useTranslations("reports.frame")
  const locale = useLocale()
  const when = useWhen()
  const id = reportIdOf(useSearchParams().get("id"))
  const scope = `report:${id ?? "none"}`
  const f = useFilters(scope)
  const picked = useFiltersPicked(scope)
  const live = useSavedReport(id, scope, picked ? f : null)
  const [dlg, setDlg] = React.useState<"export" | "share" | "schedule" | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const d = live.data

  // A finance report opens only for the finance area, also when it is shared with everyone.
  if (live.state === "denied") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={tf("noAccess")} description={tf("noAccessText")} className="py-16" />
        </div>
      </PageContainer>
    )
  }

  if (live.state === "missing") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="document-text"
            title={t("notFound")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={LIBRARY_HREF}>{t("backToList")}</Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }

  const name = d ? label(d.report.name, locale) : ""
  const content: ExportContent = { name, slug: `report-${id}`, scope, sections: [], report: id ?? undefined }
  const actions = d && (
    <>
      {d.can.edit && (
        <Button variant="outline" asChild>
          <Link href={builderHref(String(id))}>
            <Icon name="edit-2" size={20} />
            {t("edit")}
          </Link>
        </Button>
      )}
      {d.can.share && (
        <Button variant="outline" onClick={() => setDlg("share")}>
          <Icon name="share" size={20} />
          {t("share")}
        </Button>
      )}
      {d.can.export &&
        (d.available ? (
          <Button onClick={() => setDlg("export")}>
            <Icon name="export" size={20} />
            {t("export")}
          </Button>
        ) : (
          // A report whose data has no source yet has nothing to export.
          <UnavailableTip>
            <Button disabled>
              <Icon name="export" size={20} />
              {t("export")}
            </Button>
          </UnavailableTip>
        ))}
    </>
  )

  return (
    <>
      <PageTitle
        title={name}
        crumbs={[
          { label: tn("reports"), href: "/reports" },
          { label: tt("library"), href: LIBRARY_HREF },
        ]}
        back={LIBRARY_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={LIBRARY_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
        <ActionMenu
          title={name}
          description={d?.report.last_run_at ? t("lastRun", { when: when(d.report.last_run_at) }) : undefined}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[...(d?.can.schedule ? [{ key: "schedule", icon: "calendar-2" as const, label: t("scheduleIt"), onSelect: () => setDlg("schedule") }] : []), { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
        />
      </div>
      <PageContainer className="@container/rp">
        <PageHeader actions={actions ?? undefined} />
        {d || picked || live.state === "error" ? <FiltersBar scope={scope} /> : <Skeleton className="h-14 rounded-xl" />}
        {live.state === "error" ? (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-5">
            <p className="text-sm font-medium text-foreground">{tl("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{tl("loadFailedText")}</p>
            <Button variant="link" size="sm" className="h-auto p-0" onClick={live.reload}>
              {tc("tryAgain")}
            </Button>
          </div>
        ) : !d ? (
          <Loading />
        ) : (
          <div className={cn("grid gap-4 @[66rem]/rp:grid-cols-[minmax(0,1fr)_360px] @[66rem]/rp:items-start @[66rem]/rp:gap-6", live.state === "loading" && "opacity-60")} aria-busy={live.state === "loading"}>
            <LiveViewer d={d} f={f} />
            <LiveSide d={d} onShare={d.can.share ? () => setDlg("share") : undefined} onSchedule={d.can.schedule ? () => setDlg("schedule") : undefined} />
          </div>
        )}
      </PageContainer>
      {dlg === "export" && d && <ExportDialog content={content} onOpenChange={close} />}
      {dlg === "share" && d && <LiveShareDialog page={d} onOpenChange={close} onSaved={live.reload} />}
      {dlg === "schedule" && d && <LiveScheduleDialog target={`report:${d.report.id}`} targetName={d.report.name} onOpenChange={close} onSaved={live.reload} />}
    </>
  )
}
