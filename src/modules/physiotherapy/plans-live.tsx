"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { saveBlob } from "@/lib/export/files"
import { exportPhysioPlans, listPhysioPlans, type ApiPhysioName, type ApiPhysioPlanBanner, type ApiPhysioPlanRow, type ApiPhysioPlanSummary } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { PhysioFrame } from "./frame"
import { NEW_PLAN_HREF, PHYSIO_HREF, planHref } from "./href"
import { Latin, ProgressBadge, PtChip } from "./parts"

/** Rows of the first page, for the skeleton (the server gives 10 at a time). */
const PAGE = 10

type Loaded = { rows: ApiPhysioPlanRow[]; summary: ApiPhysioPlanSummary; page: number; last: number }

function useName() {
  const ar = useLocale() === "ar"
  return (o: ApiPhysioName | null) => (o === null ? "" : ar ? o.name_ar || o.name_en : o.name_en || o.name_ar)
}

/** The day of an instant on the clinic's clock. */
const dayOf = (at: string) => riyadhToday(Date.parse(at))
/** Within 7 days a weekday is enough to name the day. */
const thisWeek = (at: string) => dayOf(at) < riyadhToday(Date.now() + 7 * 86_400_000)

/** "Sun 10:00", "Today 13:30"; a booking a week away or more names its date. */
function useNext() {
  const t = useTranslations("physiotherapy.plans")
  const dates = useDates()
  return (at: string | null) => {
    if (!at) return "—"
    const time = riyadhTime(at)
    const day = dayOf(at)
    if (day === riyadhToday()) return t("today", { time })
    return `${thisWeek(at) ? dates.weekdayShort(day) : dates.dayMonth(day)} ${time}`
  }
}

/** The pages of the list; "Show more" adds the next one. */
function usePlanPages() {
  const [data, setData] = React.useState<Loaded | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    const ctl = new AbortController()
    listPhysioPlans(1, ctl.signal).then(
      (res) => {
        if (res.summary) setData({ rows: res.data, summary: res.summary, page: 1, last: res.meta.last_page })
        else setFailed(true)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])

  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  /** Resolves to false when the next page did not load. */
  const more = async () => {
    if (!data || busy) return true
    setBusy(true)
    try {
      const res = await listPhysioPlans(data.page + 1)
      setData((d) => {
        if (!d) return d
        // A plan that moved on the server since the last page is not shown twice.
        const seen = new Set(d.rows.map((p) => p.no))
        return { ...d, rows: [...d.rows, ...res.data.filter((p) => !seen.has(p.no))], page: res.meta.page, last: res.meta.last_page }
      })
      return true
    } catch {
      return false
    } finally {
      setBusy(false)
    }
  }
  return { data, failed, busy, retry, more }
}

/**
 * Physiotherapy · Plans of care on the real API: the red "needs a progress report" banner (the report that is due longest), then the active and paused
 * plans in the server's order, 10 at a time. Condition, progress and the banner are for who sees clinical data; the others see the therapist instead.
 * Open and Write report wait for the pages of a plan.
 */
export function PlansLive() {
  const t = useTranslations("physiotherapy.plans")
  const tt = useTranslations("physiotherapy.today")
  const tn = useTranslations("shell.nav")
  const tcm = useTranslations("common")
  const locale = useLocale()
  const canCreate = useHolds("physiotherapy.plans.create")
  const exportAll = useHolds("physiotherapy.export")
  const exportOwn = useHolds("physiotherapy.export.own")
  const clinical = useHolds("physiotherapy.clinical.view")
  const { data, failed, busy, retry, more } = usePlanPages()
  const s = data?.summary

  const [exporting, setExporting] = React.useState(false)
  const leaving = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => leaving.current?.abort(), [])

  const exportList = async () => {
    const asking = new AbortController()
    leaving.current = asking
    setExporting(true)
    try {
      const blob = await exportPhysioPlans(locale === "ar" ? "ar" : "en", asking.signal)
      if (asking.signal.aborted) return
      if (!blob) {
        toast.message(t("exportLater"), { description: t("exportLaterText") })
        return
      }
      const file = `physiotherapy-plans-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: file })
    } catch {
      if (asking.signal.aborted) return
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
    } finally {
      if (!asking.signal.aborted) setExporting(false)
    }
  }
  const showMore = async () => {
    if (!(await more())) toast.error(t("loadFailed"), { description: t("loadFailedText"), retry: () => void showMore() })
  }

  return (
    <PhysioFrame
      counts={s?.tabs}
      actions={
        (exportAll || exportOwn) && (
          <Button variant="outline" disabled={exporting} onClick={() => void exportList()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      {s?.banner && <Banner plan={s.banner} n={s.reports_due ?? 1} />}

      <section aria-labelledby="pt-plans" data-tour="list" className="@container/pl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/pl:p-5">
        <header className="flex flex-col gap-1">
          <h2 id="pt-plans" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          {s ? <p className="text-xs text-muted-foreground">{t("text", { n: s.active, ending: s.ending })}</p> : !failed && <Skeleton className="h-4 w-44" />}
        </header>
        {!data ? (
          failed ? (
            <EmptyState
              icon="danger"
              title={t("loadFailed")}
              description={t("loadFailedText")}
              className="py-12"
              actions={
                <Button variant="outline" size="sm" onClick={retry}>
                  {tcm("actions.tryAgain")}
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
              {Array.from({ length: PAGE }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          )
        ) : data.rows.length === 0 ? (
          <EmptyState
            icon="clipboard-text"
            title={t("empty")}
            description={t("emptyText")}
            className="py-12"
            actions={
              canCreate ? (
                <Button asChild>
                  <Link href={NEW_PLAN_HREF}>
                    <Icon name="add" size={24} />
                    {tt("newPlan")}
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <PlansTable rows={data.rows} clinical={clinical} />
            <PlanCards rows={data.rows} clinical={clinical} />
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: data.rows.length, total: data.summary.active })}</span>
              {data.page < data.last && (
                <Button variant="outline" size="sm" onClick={() => void showMore()} disabled={busy}>
                  {t("showMore")}
                </Button>
              )}
            </footer>
          </>
        )}
      </section>
    </PhysioFrame>
  )
}

/** The reports that are due: one line of the one that waits longest. Who may write reports sees Write report; the others see Open. */
function Banner({ plan, n }: { plan: ApiPhysioPlanBanner; n: number }) {
  const t = useTranslations("physiotherapy.plans")
  const dates = useDates()
  const name = useName()
  const mayWrite = useHolds("physiotherapy.reports.write")
  const at = plan.next_session_at
  const day = !at ? t("soon") : thisWeek(at) ? dates.weekdayLong(dayOf(at)) : dates.dayMonth(dayOf(at))
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-xl bg-destructive-soft p-4 sm:flex-row sm:items-center">
      <Icon name="danger" size={24} className="shrink-0 text-destructive max-sm:hidden" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-destructive">
        <span className="text-sm font-medium">{t("banner", { n })}</span>
        <span className="text-xs tabular-nums">
          <bdi>{t("bannerText", { name: name(plan.patient), n: plan.sessions_used, of: plan.sessions_planned, doctor: name(plan.doctor), day })}</bdi>
        </span>
      </div>
      {mayWrite ? (
        <UnavailableTip className="flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-sm:w-full">
          <Button variant="destructive" className="max-sm:w-full" disabled data-flow="pt-write-report">
            <Icon name="document-text" size={24} />
            {t("write")}
          </Button>
        </UnavailableTip>
      ) : (
        <Button variant="destructive" className="max-sm:w-full" asChild>
          <Link href={planHref(plan.no)}>
            <Icon name="document-text" size={24} />
            {t("open")}
          </Link>
        </Button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ rows */

function Progress({ p }: { p: ApiPhysioPlanRow }) {
  const t = useTranslations("physiotherapy.plans")
  if (p.progress === null) return <span className="text-muted-foreground">—</span>
  if (p.progress === "paused" || p.progress === "paused_red_flag") return <StatusBadge tone="destructive">{t(p.progress === "paused" ? "paused" : "pausedFlag")}</StatusBadge>
  return <ProgressBadge progress={p.progress} />
}

/** The diagnosis and the area of the body. */
function Condition({ p }: { p: ApiPhysioPlanRow }) {
  const t = useTranslations("physiotherapy.area")
  const name = useName()
  if (!p.condition) return null
  return (
    <div className="flex min-w-0 flex-wrap gap-1">
      <PtChip className="h-6 max-w-full">
        <span className="truncate">{name(p.condition.diagnosis)}</span>
      </PtChip>
      <PtChip className="h-6">{t(p.condition.area)}</PtChip>
    </div>
  )
}

function PatientCell({ p, sub }: { p: ApiPhysioPlanRow; sub?: React.ReactNode }) {
  const label = useName()(p.patient)
  const name = <span className="truncate text-sm font-medium text-foreground">{label}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{p.patient.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {isModuleEnabled("patients") && can("patients") ? (
          <Link href={patientHref(String(p.patient.id))} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {name}
          </Link>
        ) : (
          name
        )}
        {sub && <span className="truncate text-xs text-muted-foreground tabular-nums">{sub}</span>}
      </div>
    </div>
  )
}

function PlansTable({ rows, clinical }: { rows: ApiPhysioPlanRow[]; clinical: boolean }) {
  const t = useTranslations("physiotherapy.plans")
  const name = useName()
  const next = useNext()
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  const head = clinical ? (["plan", "patient", "condition", "progress", "sessions", "next"] as const) : (["plan", "patient", "therapist", "sessions", "next"] as const)
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/pl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[104px]" />
          <col className={clinical ? "w-[22%]" : undefined} />
          <col />
          {clinical && <col className="w-[150px]" />}
          <col className="w-[84px]" />
          <col className="w-[112px]" />
          <col className="w-[84px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            {head.map((k) => (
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
          {rows.map((p) => (
            <tr key={p.no} className="border-t">
              <td className={cn(td, "text-xs text-foreground")}>
                <Latin>{p.no}</Latin>
              </td>
              <td className={td}>
                <PatientCell p={p} />
              </td>
              {clinical ? (
                <>
                  <td className={td}>
                    <Condition p={p} />
                  </td>
                  <td className={td}>
                    <Progress p={p} />
                  </td>
                </>
              ) : (
                <td className={cn(td, "truncate")}>{name(p.therapist)}</td>
              )}
              <td className={cn(td, "tabular-nums")}>
                <bdi dir="ltr">{`${p.sessions_used} / ${p.sessions_planned}`}</bdi>
              </td>
              <td className={cn(td, "tabular-nums", p.late_to_book ? "text-destructive" : "text-foreground")}>{next(p.next_session_at)}</td>
              <td className={cn(td, "text-end")}>
                <Button size="sm" variant={p.report_due ? "default" : "outline"} asChild>
                  <Link href={planHref(p.no)} aria-label={t("openPlan", { no: p.no })} data-flow={`pt-plan-${p.no}`}>
                    {t("open")}
                  </Link>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PlanCards({ rows, clinical }: { rows: ApiPhysioPlanRow[]; clinical: boolean }) {
  const t = useTranslations("physiotherapy.plans")
  const name = useName()
  const next = useNext()
  return (
    <ul className="flex flex-col @4xl/pl:hidden">
      {rows.map((p) => (
        <li key={p.no} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <PatientCell p={p} sub={<Latin>{p.no}</Latin>} />
            </div>
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href={planHref(p.no)} aria-label={t("openPlan", { no: p.no })} data-flow={`pt-plan-${p.no}`}>
                <Icon name="arrow-right-1" size={24} />
              </Link>
            </Button>
          </div>
          {clinical ? <Condition p={p} /> : <span className="text-xs text-muted-foreground">{name(p.therapist)}</span>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground tabular-nums">
            {clinical && <Progress p={p} />}
            <span>{t("sessionsOf", { n: p.sessions_used, of: p.sessions_planned })}</span>
            <span className={cn(p.late_to_book && "text-destructive")}>{t("nextAt", { when: next(p.next_session_at) })}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
