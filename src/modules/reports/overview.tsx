"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatCard } from "@/components/ds/stat-card"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { REP_TODAY, daysBetween } from "./data"
import { CLINICAL_HREF, DOCTORS_HREF, FINANCE_HREF, LIBRARY_HREF, OPERATIONS_HREF, SCHEDULES_HREF, reportHref, returnHref } from "./href"
import { MEASURES } from "./measures"
import { FAVOURITES, NEXT_SEND, RETURNS_DUE, type AreaId } from "./overview-data"
import { useCompareMonth, useOverview, type OvFigure } from "./overview-source"
import { useB, useChange, useNumbers } from "./parts"
import { useRepAccess } from "./access"
import { useFavourites, useLibrary, useSubmitted } from "./store"
import { useLastRun, useLiveSchedule, useScheduleText } from "./library-list"
import { lastRunOf } from "./library-live"

const KPI = "max-md:gap-3 max-md:p-4 [&>div:nth-child(2)]:whitespace-nowrap max-md:[&>div:nth-child(2)]:text-xl"
const AREA_HREF: Record<AreaId, string> = { operations: OPERATIONS_HREF, finance: FINANCE_HREF, clinical: CLINICAL_HREF, doctors: DOCTORS_HREF }

/** A figure's value in its unit ("8,412", "9.8%", "SAR 2.84M", "3.2 h", "14.2"). */
export function useFigure() {
  const n = useNumbers()
  const t = useTranslations("reports.units")
  return (f: { measure: OvFigure["measure"]; now: number }, opts?: { unit?: boolean }) => {
    const u = MEASURES[f.measure].unit
    if (u === "percent") return `${Number.isInteger(f.now) ? f.now : f.now.toFixed(1)}%`
    if (u === "sar") return n.money(f.now, opts)
    if (u === "hours") return t("hours", { n: f.now.toFixed(1) })
    if (u === "minutes") return t("minutes", { n: f.now })
    return Number.isInteger(f.now) ? n.count(f.now) : f.now.toFixed(1)
  }
}

/** The area tabs this role and branch can open (a card or KPI for a hidden area isn't shown). */
function useAreaOn() {
  const allowed = useRepAccess().tabs
  return (a: AreaId) => allowed.includes(a) && isTabEnabled("reports", a)
}

/** A card that failed to load: what happened and a retry link (one request feeds every card, so one retry reloads them all). */
function LoadFailed({ className }: { className?: string }) {
  const t = useTranslations("reports.overview")
  const tc = useTranslations("common.actions")
  const { reload } = useOverview()
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-2 rounded-xl border bg-card p-5", className)}>
      <p className="text-sm font-medium text-foreground">{t("loadFailed")}</p>
      <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
      <Button variant="link" size="sm" className="h-auto p-0" onClick={reload}>
        {tc("tryAgain")}
      </Button>
    </div>
  )
}

/** Overview KPIs: visits, revenue, no-show rate, claim rejections, each with its change vs last period. */
export function OverviewKpis() {
  const t = useTranslations("reports.overview.kpi")
  const tu = useTranslations("common.availability")
  const n = useNumbers()
  const fig = useFigure()
  const change = useChange()
  const on = useAreaOn()
  const o = useOverview()
  const month = useCompareMonth(o.compareFrom)
  if (o.state === "loading") {
    return (
      <div className="grid grid-cols-2 gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none xl:gap-6" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
    )
  }
  if (o.state === "error") return <LoadFailed />
  const card = (f: OvFigure | null, label: string, icon: IconName, tile: "accent" | "success" | "warning" | "destructive", caption: string | null) => {
    if (!f) return null
    // No source or no data yet: say so, never a zero.
    if (f.now === null) return <StatCard className={KPI} icon={icon} tile={tile} label={label} value="—" caption={tu("notAvailable")} />
    const c = f.before === null ? null : change(f.measure, f.now, f.before, f.kind)
    return (
      <StatCard
        className={KPI}
        icon={icon}
        tile={tile}
        label={label}
        value={fig({ measure: f.measure, now: f.now }, { unit: true })}
        delta={c && <span dir="ltr">{c.text}</span>}
        deltaTone={c?.tone}
        caption={caption ?? undefined}
      />
    )
  }
  const visitsCaption = o.live ? (month ? t("visitsCaptionMonth", { month }) : null) : t("visitsCaption")
  return (
    <div className="grid grid-cols-2 gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none xl:gap-6">
      {on("operations") && card(o.visits, t("visits"), "trend-up", "accent", visitsCaption)}
      {on("finance") && card(o.revenue, t("revenue"), "money-recive", "success", o.collectedPct === null ? null : t("revenueCaption", { n: o.collectedPct }))}
      {on("operations") && card(o.noShow, t("noShow"), "calendar-remove", "warning", o.missedVisits === null ? null : t("noShowCaption", { n: n.count(o.missedVisits) }))}
      {on("finance") && card(o.claims, t("claims"), "danger", "destructive", o.rejectedAmount === null ? null : n.money(o.rejectedAmount))}
    </div>
  )
}

/** 10-day mini bars, today the dark one. A day with no data is the shortest bar; a card with no series says so. */
function MiniBars({ values, label }: { values: (number | null)[] | null; label: string }) {
  const tu = useTranslations("common.availability")
  if (!values) return <p className="flex h-10 items-end text-xs text-muted-foreground">{tu("notAvailable")}</p>
  const max = Math.max(1, ...values.map((v) => v ?? 0))
  return (
    <div role="img" aria-label={label} className="flex h-10 items-end gap-1">
      {values.map((v, i) => (
        <span key={i} className={cn("flex-1 rounded-t-[3px]", i === values.length - 1 ? "bg-primary" : "bg-primary/25")} style={{ height: `${Math.max(14, ((v ?? 0) / max) * 100)}%` }} />
      ))}
    </div>
  )
}

/**
 * Widget / Rep Areas: Operations, Finance, Clinical, Doctors — each with 2 headline figures + change badges (a bad
 * move shows amber here: something to watch, not an alarm) and a 10-day mini bar chart; the card opens its tab. On the real
 * session the four dashboards are not on the API yet, so the card is not a link and says so.
 */
export function AreaCards() {
  const t = useTranslations("reports.overview")
  const tt = useTranslations("shell.tabs.reports")
  const tu = useTranslations("common.availability")
  const fig = useFigure()
  const change = useChange()
  const on = useAreaOn()
  const o = useOverview()
  if (o.state === "loading") {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:gap-6" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-48 rounded-xl" />
        ))}
      </div>
    )
  }
  if (o.state === "error") return <LoadFailed />
  const areas = o.areas.filter((a) => on(a.id))
  if (!areas.length) return null
  const CARD = "group flex flex-col gap-4 rounded-xl border bg-card p-5"
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:gap-6">
      {areas.map((a) => {
        const body = (
          <>
            <span className="flex items-center gap-3">
              <span aria-hidden className="inline-flex size-9 items-center justify-center rounded-lg bg-accent text-primary">
                <Icon name={a.icon} size={20} />
              </span>
              <span className="flex-1 text-lg font-semibold text-foreground">{tt(a.id)}</span>
              {o.live ? <span className="text-xs text-muted-foreground">{tu("notAvailable")}</span> : <Icon name="arrow-right-1" size={20} className="text-muted-foreground group-hover:text-foreground" />}
            </span>
            <span className="grid grid-cols-2 gap-3">
              {a.figures.map((f) => {
                const c = f.now === null || f.before === null ? null : change(f.measure, f.now, f.before, f.kind, { unit: f.unit, bad: "warning" })
                return (
                  <span key={f.measure} className="flex min-w-0 flex-col gap-1">
                    <span className="truncate text-xs text-muted-foreground">{t(`figure.${f.measure}` as "figure.visits")}</span>
                    {f.now === null ? (
                      <span className="text-sm text-muted-foreground">{tu("notAvailable")}</span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <bdi dir="ltr" className="text-lg font-semibold whitespace-nowrap text-foreground tabular-nums">
                          {fig({ measure: f.measure, now: f.now })}
                        </bdi>
                        {c && (
                          <StatusBadge tone={c.tone}>
                            <span dir="ltr">{c.text}</span>
                          </StatusBadge>
                        )}
                      </span>
                    )}
                  </span>
                )
              })}
            </span>
            <MiniBars values={a.days} label={t("bars", { area: tt(a.id) })} />
          </>
        )
        return o.live ? (
          <div key={a.id} data-unavailable className={CARD}>
            {body}
          </div>
        ) : (
          <Link key={a.id} href={AREA_HREF[a.id]} className={cn(CARD, "outline-none transition-colors hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
            {body}
          </Link>
        )
      })}
    </div>
  )
}

function SideCard({ id, title, text, end, children }: { id: string; title: string; text: string; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={id} className="text-lg font-semibold text-foreground">
            {title}
          </h2>
          <p className="text-xs text-muted-foreground">{text}</p>
        </div>
        {end}
      </header>
      {children}
    </section>
  )
}

function Row({ href, lead, title, sub }: { href: string; lead: React.ReactNode; title: React.ReactNode; sub: React.ReactNode }) {
  return (
    <li className="border-b last:border-b-0">
      <Link href={href} className="flex items-center gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {lead}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm text-foreground">{title}</span>
          <span className="text-xs text-muted-foreground">{sub}</span>
        </span>
        <Icon name="arrow-right-1" size={24} className="shrink-0 text-foreground" />
      </Link>
    </li>
  )
}

/** A row whose page is not on the API yet: shown, not a link, and says "Not available yet" (D49). */
function OffRow({ lead, title, sub }: { lead: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode }) {
  const tu = useTranslations("common.availability")
  return (
    <li data-unavailable className="flex items-center gap-3 border-b py-3 last:border-b-0">
      {lead}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm text-foreground">{title}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
        <span className="text-xs text-muted-foreground">{tu("notAvailable")}</span>
      </span>
    </li>
  )
}

/** Widget / Rep Favourites: the starred reports (→ report page), Library link. */
export function Favourites() {
  const t = useTranslations("reports.overview")
  const tt = useTranslations("shell.tabs.reports")
  const b = useB()
  const ids = useFavourites()
  const library = useLibrary()
  const sched = useScheduleText()
  const lastRun = useLastRun()
  const t2 = useTranslations("reports.library.when")
  const overview = useOverview()
  const live = overview.live
  const liveSched = useLiveSchedule()
  const dates = useDates()
  const access = useRepAccess()
  // The design's four keep their drawn line; anything starred later shows its schedule, else when it last ran.
  // On the real session the rows are the user's own stars from the API.
  const ranWhen = (iso: string | null) => {
    if (!iso) return "—"
    const w = lastRunOf(iso)
    if (w.kind === "today") return t2("today", { time: w.time })
    if (w.kind === "yesterday") return t2("yesterdayAt", { time: w.time })
    return dates.dayMonth(iso)
  }
  const rows = live
    ? overview.favourites.map((f) => {
        const when = liveSched(f.schedule) ?? t2("ran", { when: ranWhen(f.last_run_at) })
        return { id: String(f.id), name: f.name, area: f.area, when: { en: when, ar: when } }
      })
    : ids
        .map((id) => {
          const fav = FAVOURITES.find((f) => f.id === id)
          if (fav) return fav
          const r = library.find((x) => x.id === id)
          return r && { id: r.id, name: r.name, area: r.area, when: { en: sched(r) ?? t2("ran", { when: lastRun(r.lastRun) }), ar: sched(r) ?? t2("ran", { when: lastRun(r.lastRun) }) } }
        })
        .filter((x): x is (typeof FAVOURITES)[number] => !!x)
  // The Library link needs the branch to have the tab and, on the real session, the user to hold reports.report.view.
  const lib = isTabEnabled("reports", "library") && (!live || access.tabs.includes("library"))
  return (
    <SideCard
      id="rep-fav"
      title={t("favTitle")}
      text={t("favText")}
      end={
        lib && (
          <Button variant="outline" size="sm" asChild>
            <Link href={LIBRARY_HREF}>{tt("library")}</Link>
          </Button>
        )
      }
    >
      {rows.length === 0 ? (
        <EmptyState icon="star-1" title={t("favEmpty")} description={t("favEmptyText")} className="py-8" />
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) =>
            live ? (
              // Opening a report waits for its page (REP-07): the row shows and says so (D49).
              <OffRow key={r.id} lead={<Icon name="star-1" size={20} className="shrink-0 text-warning" />} title={b(r.name)} sub={`${tt(r.area)} · ${b(r.when)}`} />
            ) : (
              <Row
                key={r.id}
                href={lib ? reportHref(r.id) : LIBRARY_HREF}
                lead={<Icon name="star-1" size={20} className="shrink-0 text-warning" />}
                title={b(r.name)}
                sub={`${tt(r.area)} · ${b(r.when)}`}
              />
            )
          )}
        </ul>
      )}
    </SideCard>
  )
}

/** Widget / Rep Deadlines (Coming up): official returns by due date (→ Return) and the next scheduled send (→ Schedules). */
export function ComingUp() {
  const t = useTranslations("reports.overview")
  const tt = useTranslations("shell.tabs.reports")
  const b = useB()
  const dates = useDates()
  const locale = useLocale()
  const access = useRepAccess()
  const live = useOverview().live
  const returns = isTabEnabled("reports", "returns") && access.tabs.includes("returns")
  const schedules = isTabEnabled("reports", "schedules")
  const tile = { destructive: "bg-destructive-soft text-destructive-soft-foreground", warning: "bg-warning-soft text-warning-soft-foreground", info: "bg-info-soft text-info-soft-foreground", muted: "bg-muted text-foreground" }
  const lead = (icon: IconName, tone: keyof typeof tile) => (
    <span aria-hidden className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-lg", tile[tone])}>
      <Icon name={icon} size={20} />
    </span>
  )
  const send = NEXT_SEND.at
  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${send.slice(0, 10)}T12:00:00Z`))
  const submitted = useSubmitted()
  // The official returns and the schedules are not on the API yet (REP-09, REP-10): their rows stay, switched off, with no sample figures.
  if (live) {
    return (
      <SideCard id="rep-coming" title={t("comingTitle")} text={t("comingText")}>
        <ul className="flex flex-col">
          {returns && <OffRow lead={lead("calendar-2", "info")} title={tt("returns")} />}
          {schedules && <OffRow lead={lead("send-2", "muted")} title={t("nextSend")} />}
        </ul>
      </SideCard>
    )
  }
  return (
    <SideCard id="rep-coming" title={t("comingTitle")} text={t("comingText")}>
      <ul className="flex flex-col">
        {returns &&
          RETURNS_DUE.filter((r) => !submitted[r.id]).map((r) => {
            const d = daysBetween(REP_TODAY, r.due)
            const due = d <= 1 ? (d <= 0 ? t("dueToday") : t("dueTomorrow")) : t("dueOn", { date: dates.dayMonth(r.due) })
            const tone = d <= 1 ? "destructive" : r.warnings ? "warning" : "info"
            const icon: IconName = d <= 1 ? "danger" : r.warnings ? "timer-1" : "calendar-2"
            return (
              <Row
                key={r.id}
                href={returnHref(r.id)}
                lead={lead(icon, tone)}
                title={b(r.name)}
                sub={[b(r.period), due, r.warnings ? t("warnings", { n: r.warnings }) : ""].filter(Boolean).join(" · ")}
              />
            )
          })}
        {schedules && (
          <Row
            href={SCHEDULES_HREF}
            lead={lead("send-2", "muted")}
            title={t("nextSend")}
            sub={t("nextSendText", { day: weekday, time: send.slice(11, 16), reports: NEXT_SEND.reports, people: NEXT_SEND.people })}
          />
        )}
      </ul>
    </SideCard>
  )
}
