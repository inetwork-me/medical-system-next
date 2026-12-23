"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { PT_TODAY, timeOf } from "./data"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF, planHref } from "./href"
import { planProgress, planStatus, reportDue } from "./machine"
import { Latin, PatientWho, ProgressBadge, PtChip } from "./parts"
import { ptCan } from "./roles"
import { usePlans } from "./store"
import { usePtText } from "./text"
import { usePlanCounts } from "./today"
import type { PlanOfCare } from "./types"

const PAGE = 10

/** "Sun 10:00", "Today 13:30" — the plan's next booked session. */
function useNext() {
  const t = useTranslations("physiotherapy.plans")
  const dates = useDates()
  return (p: PlanOfCare) => {
    if (!p.nextSession) return "—"
    const time = timeOf(p.nextSession)
    return p.nextSession.slice(0, 10) === PT_TODAY ? t("today", { time }) : `${dates.weekdayShort(p.nextSession)} ${time}`
  }
}

/**
 * Physiotherapy · Plans of care: the red "needs a progress report" banner (Write report opens the plan's report), then
 * Active plans — plan, patient, condition chips, progress, sessions used of planned, next session (red when it's late
 * to book) and Open. Report-due plans first. Actions: Export.
 */
export function Plans() {
  const t = useTranslations("physiotherapy.plans")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("physiotherapy.progress")
  const { b, ar, doctorName, staffName } = usePtText()
  const dates = useDates()
  const next = useNext()
  const plans = usePlans()
  const pc = usePlanCounts()
  const [shown, setShown] = React.useState(PAGE)
  const live = plans.filter((p) => !["completed", "discharged"].includes(planStatus(p)))
  const rows = [...live].sort((a, z) => Number(reportDue(z)) - Number(reportDue(a)) || z.id.localeCompare(a.id))
  const due = rows.filter(reportDue)
  const first = due[0]

  const exportList = () => {
    const file = `physiotherapy-plans-${stamp()}.xlsx`
    const head = (["plan", "patient", "condition", "progress", "sessions", "next", "therapist"] as const).map((k) => t(`col.${k}`))
    const body = rows.map((p) => [p.id, `${b(p.patient.name)} · ${p.patient.mrn}`, p.program.map(b).join(", "), tp(planProgress(p)), `${p.sessionsUsed} / ${p.sessionsPlanned}`, next(p), staffName(p.therapistId)])
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: file })
  }

  return (
    <PhysioFrame
      actions={
        ptCan("export") && (
          <Button variant="outline" onClick={exportList} data-flow="py-plans-export">
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      {first && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl bg-destructive-soft p-4 sm:flex-row sm:items-center">
          <Icon name="danger" size={24} className="shrink-0 text-destructive max-sm:hidden" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-destructive">
            <span className="text-sm font-medium">{t("banner", { n: due.length })}</span>
            <span className="text-xs tabular-nums">
              <bdi>
                {t("bannerText", {
                  name: b(first.patient.name),
                  n: first.sessionsUsed,
                  of: first.sessionsPlanned,
                  doctor: doctorName(first.referral.doctorId),
                  day: first.nextSession ? dates.weekdayLong(first.nextSession) : t("soon"),
                })}
              </bdi>
            </span>
          </div>
          <Button variant="destructive" asChild className="max-sm:w-full" data-flow="py-write-report">
            <Link href={planHref(first.id, "report")}>
              <Icon name="document-text" size={24} />
              {t("write")}
            </Link>
          </Button>
        </div>
      )}

      <section aria-labelledby="pt-plans" data-tour="list" className="@container/pl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/pl:p-5">
        <header className="flex flex-col gap-1">
          <h2 id="pt-plans" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("text", { n: pc.active, ending: pc.ending })}</p>
        </header>
        {rows.length === 0 ? (
          <EmptyState icon="clipboard-text" title={t("empty")} description={t("emptyText")} className="py-12" />
        ) : (
          <>
            <PlansTable rows={rows.slice(0, shown)} />
            <PlanCards rows={rows.slice(0, shown)} />
            <footer className="flex items-center gap-3">
              <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: Math.min(shown, rows.length), total: pc.active })}</span>
              {rows.length > shown && (
                <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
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

function Progress({ p }: { p: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plans")
  if (p.pausedReason) return <StatusBadge tone="destructive">{t(p.pausedReason === "red_flag" ? "pausedFlag" : "paused")}</StatusBadge>
  return <ProgressBadge progress={planProgress(p)} />
}

function PlansTable({ rows }: { rows: PlanOfCare[] }) {
  const t = useTranslations("physiotherapy.plans")
  const { b } = usePtText()
  const next = useNext()
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/pl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[104px]" />
          <col className="w-[22%]" />
          <col />
          <col className="w-[150px]" />
          <col className="w-[84px]" />
          <col className="w-[112px]" />
          <col className="w-[84px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            {(["plan", "patient", "condition", "progress", "sessions", "next"] as const).map((k) => (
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
          {rows.map((p) => {
            const due = reportDue(p)
            return (
              <tr key={p.id} className="border-t">
                <td className={cn(td, "text-xs text-foreground")}>
                  <Latin>{p.id}</Latin>
                </td>
                <td className={td}>
                  <PatientWho p={p.patient} sub={null} />
                </td>
                <td className={td}>
                  <div className="flex flex-wrap gap-1">
                    {p.program.map((x) => (
                      <PtChip key={x.en} className="h-6">
                        {b(x)}
                      </PtChip>
                    ))}
                  </div>
                </td>
                <td className={td}>
                  <Progress p={p} />
                </td>
                <td className={cn(td, "tabular-nums")}>
                  <bdi dir="ltr">{`${p.sessionsUsed} / ${p.sessionsPlanned}`}</bdi>
                </td>
                <td className={cn(td, "tabular-nums", p.nextLate ? "text-destructive" : "text-foreground")}>{next(p)}</td>
                <td className={cn(td, "text-end")}>
                  <Button size="sm" variant={due ? "default" : "outline"} asChild data-flow={`py-plan-${p.id}`}>
                    <Link href={planHref(p.id, due ? "report" : "assessment")} aria-label={t("openPlan", { no: p.id })}>
                      {t("open")}
                    </Link>
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function PlanCards({ rows }: { rows: PlanOfCare[] }) {
  const t = useTranslations("physiotherapy.plans")
  const { b, ar } = usePtText()
  const next = useNext()
  return (
    <ul className="flex flex-col @4xl/pl:hidden">
      {rows.map((p) => (
        <li key={p.id} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0">
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <PatientWho p={p.patient} sub={ar ? <Latin>{p.id}</Latin> : p.id} />
            </div>
            <Button variant="ghost" size="icon-sm" asChild data-flow={`py-plan-${p.id}`}>
              <Link href={planHref(p.id, reportDue(p) ? "report" : "assessment")} aria-label={t("openPlan", { no: p.id })}>
                <Icon name="arrow-right-1" size={24} />
              </Link>
            </Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {p.program.map((x) => (
              <PtChip key={x.en} className="h-6">
                {b(x)}
              </PtChip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground tabular-nums">
            <Progress p={p} />
            <span>{t("sessionsOf", { n: p.sessionsUsed, of: p.sessionsPlanned })}</span>
            <span className={cn(p.nextLate && "text-destructive")}>{t("nextAt", { when: next(p) })}</span>
          </div>
        </li>
      ))}
    </ul>
  )
}
