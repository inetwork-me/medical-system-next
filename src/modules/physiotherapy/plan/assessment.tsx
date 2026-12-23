"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { CLIPS, MEASURED, MEASURES, PLANNED_MEASURES, PT_TODAY, timeOf } from "../data"
import { planHref } from "../href"
import { pausePlan, reportDue, resumePlan } from "../machine"
import { ClipThumb, Notice, PtCard, PtChip, TREND_TEXT, TrendChip } from "../parts"
import { ptCan } from "../roles"
import { applyPlan } from "../store"
import { usePtText } from "../text"
import type { Measure, MeasureGroup, PlanOfCare } from "../types"
import { PlanPage, SessionChip, usePlanPage } from "./frame"

const GROUPS: MeasureGroup[] = ["rom", "strength", "function"]

/** Plan actions on Assessment & progress: Pause plan (or Resume plan) · Start session (or Write note while one runs). */
function useActions() {
  const t = useTranslations("physiotherapy.plan")
  const { plan: p, session: s, open } = usePlanPage()
  const startable = s && (s.status === "checked_in" || (s.status === "upcoming" && s.start.slice(0, 10) === PT_TODAY))
  const toggle = () => {
    const step = applyPlan(p.id, p.pausedReason ? (x) => resumePlan(x) : pausePlan)
    if (step.ok) toast.success(t(p.pausedReason ? "resumed" : "pausedToast"), { description: t(p.pausedReason ? "resumedText" : "pausedToastText") })
  }
  return (
    <>
      {ptCan("session") && (
        <Button variant="outline" onClick={toggle} data-flow="py-plan-pause">
          <Icon name={p.pausedReason ? "play" : "pause-circle"} size={24} />
          {t(p.pausedReason ? "resume" : "pause")}
        </Button>
      )}
      {ptCan("session") && startable ? (
        <Button onClick={() => open("start", s!.id)} disabled={!!p.pausedReason} data-flow="py-plan-start">
          <Icon name="tick-circle" size={24} />
          {t("startSession")}
        </Button>
      ) : s?.status === "in_session" && ptCan("write") ? (
        <Button asChild data-flow="py-plan-write">
          <Link href={planHref(p.id, "notes")}>
            <Icon name="edit-2" size={24} />
            {t("writeNote")}
          </Link>
        </Button>
      ) : null}
    </>
  )
}

/** Red banner while a report is due: "Progress report due to Dr. … by Sunday" + Write progress report. */
export function ReportBanner({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan.banner")
  const { b, doctorName } = usePtText()
  const dates = useDates()
  if (!reportDue(p) || p.pausedReason) return null
  const by = p.nextSession ?? p.endDate
  const insurer = p.insurer && isModuleEnabled("billing") ? b(p.insurer) : null
  return (
    <Notice
      tone="destructive"
      title={<bdi>{t("due", { doctor: doctorName(p.referral.doctorId), day: dates.weekdayLong(by) })}</bdi>}
      action={
        ptCan("sign") && (
          <Button variant="destructive" asChild className="shrink-0">
            <Link href={planHref(p.id, "report")}>
              <Icon name="document-text" size={20} />
              {t("write")}
            </Link>
          </Button>
        )
      }
    >
      <bdi>{insurer ? t("dueText", { payer: insurer, from: p.sessionsUsed + 1, to: p.sessionsPlanned }) : t("dueTextCash")}</bdi>
    </Notice>
  )
}

/** Red banner while a red flag pauses the plan: the finding, who was called and the instruction, + Resume plan. */
export function RedFlagBanner({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan.banner")
  const { b, doctorName } = usePtText()
  const f = p.redFlag
  if (p.pausedReason !== "red_flag" || !f) return null
  return (
    <Notice
      flow="py-flag-banner"
      tone="destructive"
      title={<bdi>{t("flag", { text: b(f.finding) })}</bdi>}
      action={
        ptCan("session") && (
          <Button variant="outline" onClick={() => applyPlan(p.id, (x) => resumePlan(x))} className="shrink-0 bg-card">
            {t("cleared")}
          </Button>
        )
      }
    >
      <bdi>{t("flagText", { doctor: doctorName(f.calledTo), time: timeOf(f.calledAt), instruction: f.instruction ?? "—" })}</bdi>
    </Notice>
  )
}

/** Plan page · Assessment & progress: header, banners, Videos & photos, a measures table per group, planned tests. */
export function PlanAssessment() {
  const { plan: p } = usePlanPage()
  const actions = useActions()
  const measures = MEASURES[p.id] ?? []
  return (
    <PlanPage actions={actions} side>
      <RedFlagBanner plan={p} />
      <ReportBanner plan={p} />
      {measures.length === 0 ? (
        <NoMeasures />
      ) : (
        <>
          <ClipsCard plan={p} />
          {GROUPS.map((g) => {
            const list = measures.filter((m) => m.group === g)
            return list.length ? <MeasuresCard key={g} group={g} list={list} n={p.sessionsUsed} /> : null
          })}
          <PlannedCard plan={p} />
        </>
      )}
    </PlanPage>
  )
}

function NoMeasures() {
  const t = useTranslations("physiotherapy.plan.measures")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="chart-2" title={t("none")} description={t("noneText")} className="py-12" />
    </div>
  )
}

/** Videos & photos: "From the sessions", "4 clips · form check · shared with the patient", tiles and Compare. */
function ClipsCard({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan.clips")
  const { b } = usePtText()
  const clips = CLIPS[p.id] ?? []
  const [picked, setPicked] = React.useState(0)
  const [compare, setCompare] = React.useState(false)
  if (!clips.length) return null
  // Compare: the picked clip next to the same movement's other week.
  const pair = clips.findIndex((c, i) => i !== picked && c.kind === clips[picked].kind)
  return (
    <PtCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          {t("title")}
          <PtChip tone="success">{t("badge")}</PtChip>
        </span>
      }
      action={<span className="hidden text-xs text-muted-foreground md:block">{t("text", { n: clips.length })}</span>}
    >
      {compare && pair >= 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {[picked, pair].sort().map((i) => (
            <ClipThumb key={i} label={b(clips[i].name)} className="aspect-video" />
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {clips.map((c, i) => (
            <li key={c.name.en}>
              <button type="button" onClick={() => setPicked(i)} aria-pressed={i === picked} className="block w-full rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <ClipThumb label={b(c.name)} selected={i === picked} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground md:hidden">{t("text", { n: clips.length })}</p>
      <Button variant="outline" size="sm" className="w-fit" onClick={() => setCompare((v) => !v)} aria-pressed={compare}>
        {t(compare ? "back" : "compare")}
      </Button>
    </PtCard>
  )
}

function MeasuresCard({ group, list, n }: { group: MeasureGroup; list: Measure[]; n: number }) {
  const t = useTranslations("physiotherapy.plan.measures")
  const tg = useTranslations("physiotherapy.group")
  const { b, val, staffName } = usePtText()
  const text = group === "function" ? t("functionText") : t("measuredText", { time: timeOf(MEASURED.at), tool: b(MEASURED.tool), by: staffName(MEASURED.by) })
  const th = "h-10 px-3 text-start text-xs font-medium text-muted-foreground first:ps-4"
  const td = "px-3 py-3 align-middle first:ps-4"
  return (
    <PtCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          {tg(group)}
          <SessionChip n={n} />
        </span>
      }
      action={<span className="hidden max-w-[50%] text-end text-xs text-muted-foreground md:block">{text}</span>}
    >
      <p className="-mt-2 text-xs text-muted-foreground md:hidden">{text}</p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead className="bg-muted">
            <tr>
              <th className={th}>{t("col.measure")}</th>
              <th className={th}>{t("col.result")}</th>
              <th className={th}>{t("col.trend")}</th>
              <th className={th}>{t("col.unit")}</th>
              <th className={th}>{t("col.goal")}</th>
              <th className={th}>{t("col.start")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.key} className={cn("border-t", m.trend === "above" && "bg-destructive-soft")}>
                <td className={cn(td, "text-foreground")}>{b(m.label)}</td>
                <td className={cn(td, typeof m.current === "number" ? "text-base font-semibold tabular-nums" : "font-medium", TREND_TEXT[m.trend])}>{val(m.current)}</td>
                <td className={td}>
                  <TrendChip trend={m.trend} />
                </td>
                <td className={cn(td, "text-muted-foreground")}>
                  <bdi>{typeof m.unit === "string" ? m.unit : b(m.unit)}</bdi>
                </td>
                <td className={cn(td, "text-muted-foreground tabular-nums")}>{val(m.goal)}</td>
                <td className={cn(td, "text-xs text-muted-foreground tabular-nums")}>{val(m.start)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PtCard>
  )
}

/** Planned tests (gait analysis, return-to-running) + Add measure. */
function PlannedCard({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan.measures")
  const { b } = usePtText()
  const list = PLANNED_MEASURES[p.id] ?? []
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4 md:p-5" aria-label={t("planned")}>
      <ul className="flex flex-col">
        {list.map((x, i) => (
          <li key={x.name.en} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <Icon name="timer-1" size={20} className="shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium text-foreground">{b(x.name)}</span>
              <span className="text-xs text-muted-foreground">{b(x.when)}</span>
            </span>
            {i === 0 && ptCan("write") && (
              <Button variant="outline" size="sm" onClick={() => toast.success(t("added"), { description: t("addedText") })}>
                {t("add")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
