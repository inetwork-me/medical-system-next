"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { getPhysioMeasures, type ApiPhysioMeasureGroup, type ApiPhysioMeasureRow, type ApiPhysioMeasures, type ApiPhysioMeasureType, type ApiPhysioPlanFlag, type ApiPhysioPlanFrame } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { planHref } from "../href"
import { Notice, PtCard, TREND_TEXT, TrendChip, ltrRun } from "../parts"
import { SessionChip } from "./frame"
import { PauseToggle, PlanPageLive, PlanSteps, riyadhDay, useApiName, usePlanLive } from "./frame-live"

const AddMeasureLive = dynamic(() => import("../dialogs/measure-live").then((m) => m.AddMeasureLive), { ssr: false })
const FlagCallLive = dynamic(() => import("../dialogs/red-flag-live").then((m) => m.FlagCallLive), { ssr: false })
const CloseFlagLive = dynamic(() => import("../dialogs/red-flag-live").then((m) => m.CloseFlagLive), { ssr: false })
const VoidMeasureLive = dynamic(() => import("../dialogs/measure-live").then((m) => m.VoidMeasureLive), { ssr: false })

/** Areas that name a part of the body, so the first table can say "Shoulder range of motion". */
const BODY = ["knee", "back_neck", "shoulder", "hip", "ankle"]

/** Plan page · Assessment & progress on the real API: the banners, Videos & photos (not available yet), a measures table per group and the planned tests. */
export function PlanAssessmentLive() {
  const t = useTranslations("physiotherapy.plan")
  const tm = useTranslations("physiotherapy.plan.measures")
  const tcm = useTranslations("common")
  const { plan: p, open, refresh } = usePlanLive()
  const mayRun = useHolds("physiotherapy.sessions.run")
  const mayWrite = useHolds("physiotherapy.notes.write")
  const [got, setGot] = React.useState<{ no: string; data: ApiPhysioMeasures } | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [adding, setAdding] = React.useState(false)
  const [voiding, setVoiding] = React.useState<ApiPhysioMeasureRow | null>(null)
  const types = React.useRef<ApiPhysioMeasureType[] | null>(null)
  const data = got?.no === p.no ? got.data : null
  const s = p.current
  const canMeasure = p.can.measure && p.status !== "discharged"

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioMeasures(p.no, ctl.signal).then(
      (res) => {
        setGot({ no: p.no, data: res.data })
        setFailed(false)
      },
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [p.no, attempt])

  const again = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }
  const apply = (next: ApiPhysioMeasures) => setGot({ no: p.no, data: next })
  const addButton = canMeasure && (
    <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
      {tm("add")}
    </Button>
  )

  return (
    <PlanPageLive
      side
      actions={
        <>
          <PlanSteps />
          <PauseToggle />
          {mayRun && s?.status === "checked_in" ? (
            <Button onClick={() => open("start")} disabled={p.status !== "active"}>
              <Icon name="tick-circle" size={24} />
              {t("startSession")}
            </Button>
          ) : mayWrite && (s?.status === "in_session" || s?.status === "note_to_write") ? (
            <Button asChild>
              <Link href={planHref(p.no, "notes", s.no)}>
                <Icon name="edit-2" size={24} />
                {t("writeNote")}
              </Link>
            </Button>
          ) : null}
        </>
      }
    >
      <FlagBanners p={p} onClear={() => open("clear")} />
      <PausedNote p={p} />
      <DueBanner p={p} />
      {!data ? (
        failed ? (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="danger"
              title={tm("loadFailed")}
              description={t("loadFailedText")}
              className="py-12"
              actions={
                <Button variant="outline" size="sm" onClick={again}>
                  {tcm("actions.tryAgain")}
                </Button>
              }
            />
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:gap-6" role="status" aria-label={tm("loading")}>
            <SkeletonCard />
            <SkeletonCard />
          </div>
        )
      ) : (
        <>
          {data.groups.length === 0 ? (
            <div className="rounded-xl border bg-card">
              <EmptyState icon="chart-2" title={tm("none")} description={tm("noneText")} className="py-12" actions={data.planned.length === 0 ? addButton || undefined : undefined} />
            </div>
          ) : (
            <ClipsOff />
          )}
          {data.groups.map((g) => (
            <GroupCard key={g.group} g={g} area={p.clinical?.area ?? ""} onVoid={canMeasure ? setVoiding : undefined} />
          ))}
          {(data.planned.length > 0 || (data.groups.length > 0 && addButton)) && <PlannedCard planned={data.planned} add={addButton} />}
        </>
      )}
      {adding && p.clinical && <AddMeasureLive no={p.no} area={p.clinical.area} startsOn={p.starts_on} rows={data?.groups.flatMap((g) => g.rows) ?? []} cache={types} onOpenChange={setAdding} onDone={apply} onChanged={refresh} />}
      {voiding && <VoidMeasureLive row={voiding} onOpenChange={(o) => !o && setVoiding(null)} onDone={apply} onChanged={again} />}
    </PlanPageLive>
  )
}

/**
 * Red banner per open red flag, the earliest first: what was found, who was called and the instruction. The first one carries "Cleared · resume plan";
 * each has "Log the call", and for a senior therapist "Logged by mistake".
 */
export function FlagBanners({ p, onClear }: { p: ApiPhysioPlanFrame; onClear: () => void }) {
  const t = useTranslations("physiotherapy.plan")
  const tf = useTranslations("physiotherapy.redFlag")
  const textOf = useFlagText()
  const { apply, refresh } = usePlanLive()
  const [step, setStep] = React.useState<{ kind: "call" | "close"; flag: ApiPhysioPlanFlag } | null>(null)
  const flags = p.clinical?.red_flags ?? []
  if (!p.paused_by_flag) return null
  const action = p.can.clear && (
    <Button variant="outline" onClick={onClear} className="shrink-0 bg-card">
      {t("banner.cleared")}
    </Button>
  )
  if (flags.length === 0) return <Notice tone="destructive" title={t("pausedFlag")} action={action} />
  const dialog = step && { flag: step.flag, text: textOf(step.flag), onOpenChange: (o: boolean) => !o && setStep(null), onDone: apply, onChanged: refresh }
  return (
    <>
      {flags.map((f, i) => (
        <FlagBanner
          key={f.id}
          f={f}
          action={
            (p.can.call || p.can.close || (i === 0 && action)) && (
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {p.can.close && (
                  <Button variant="ghost" size="sm" onClick={() => setStep({ kind: "close", flag: f })}>
                    {tf("mistake")}
                  </Button>
                )}
                {p.can.call && (
                  <Button variant="outline" onClick={() => setStep({ kind: "call", flag: f })} className="bg-card">
                    {tf("logCall")}
                  </Button>
                )}
                {i === 0 && action}
              </div>
            )
          }
        />
      ))}
      {step && dialog && step.kind === "call" && <FlagCallLive plan={p} {...dialog} />}
      {step && dialog && step.kind === "close" && <CloseFlagLive {...dialog} />}
    </>
  )
}

/** "Swelling and pain · possible clot · Left", or what was typed for Other. */
export function useFlagText() {
  const t = useTranslations("physiotherapy.measure.sides")
  const name = useApiName()
  return (f: ApiPhysioPlanFlag) => [f.other_text ?? name(f.finding), f.side && t(f.side)].filter(Boolean).join(" · ")
}

function FlagBanner({ f, action }: { f: ApiPhysioPlanFlag; action: React.ReactNode }) {
  const t = useTranslations("physiotherapy.plan.banner")
  const tc = useTranslations("physiotherapy.clear")
  const name = useApiName()
  const dates = useDates()
  const textOf = useFlagText()
  const time = (at: string) => (riyadhDay(at) === riyadhToday() ? ltrRun(riyadhTime(at)) : `${dates.dayMonth(riyadhDay(at))} ${ltrRun(riyadhTime(at))}`)
  return (
    <Notice flow="pt-flag-banner" tone="destructive" title={<bdi>{t("flag", { text: textOf(f) })}</bdi>} action={action}>
      <bdi>{f.call ? t("flagText", { doctor: f.call.doctor ? name(f.call.doctor) : tc("emergency"), time: time(f.call.at), instruction: f.call.instruction }) : t("notCalled")}</bdi>
    </Notice>
  )
}

/** Why a person paused the plan, as typed. */
export function PausedNote({ p }: { p: ApiPhysioPlanFrame }) {
  const t = useTranslations("physiotherapy.plan")
  if (p.status !== "paused" || p.paused_by_flag || !p.clinical?.pause_note) return null
  return (
    <Notice tone="warning" title={t("paused")}>
      <bdi>{p.clinical.pause_note}</bdi>
    </Notice>
  )
}

/** Red banner while a report is due. The report page is not on the API yet, so its button is off and says so. */
function DueBanner({ p }: { p: ApiPhysioPlanFrame }) {
  const t = useTranslations("physiotherapy.plan.banner")
  const dates = useDates()
  const name = useApiName()
  const mayReport = useHolds("physiotherapy.reports.write")
  if (!p.clinical?.report_due || p.status === "paused") return null
  const by = p.next_session_at ? riyadhDay(p.next_session_at) : p.ends_on
  // More than a week away, or behind us: the weekday alone would point at another day.
  const near = Date.parse(by) - Date.parse(riyadhToday())
  const day = near >= 0 && near < 7 * 864e5 ? dates.weekdayLong(by) : dates.short(by)
  const more = p.payer && p.sessions_used < p.sessions_planned
  return (
    <Notice
      tone="destructive"
      title={<bdi>{t("due", { doctor: p.doctor ? name(p.doctor) : "—", day })}</bdi>}
      action={
        mayReport && (
          <UnavailableTip>
            <Button variant="destructive" className="shrink-0" disabled>
              <Icon name="document-text" size={20} />
              {t("write")}
            </Button>
          </UnavailableTip>
        )
      }
    >
      <bdi>{more ? t("dueText", { payer: name(p.payer!), from: p.sessions_used + 1, to: p.sessions_planned }) : t("dueTextCash")}</bdi>
    </Notice>
  )
}

/** Videos & photos: no clip is stored yet, so the card only says so. */
function ClipsOff() {
  const t = useTranslations("physiotherapy.plan.clips")
  const tc = useTranslations("common.availability")
  return (
    <PtCard title={t("title")}>
      <p className="text-xs text-muted-foreground">{tc("notAvailable")}</p>
    </PtCard>
  )
}

function GroupCard({ g, area, onVoid }: { g: ApiPhysioMeasures["groups"][number]; area: string; onVoid?: (row: ApiPhysioMeasureRow) => void }) {
  const t = useTranslations("physiotherapy.plan.measures")
  const tg = useTranslations("physiotherapy.group")
  const ta = useTranslations("physiotherapy.area")
  const ts = useTranslations("physiotherapy.measure")
  const name = useApiName()
  const dates = useDates()
  const day = riyadhDay(g.measured_at)
  const time = ltrRun(riyadhTime(g.measured_at))
  const text = [day === riyadhToday() ? t("today", { time }) : t("on", { date: dates.dayMonth(day), time }), g.tool && name(g.tool), g.by && name(g.by)].filter(Boolean).join(" · ")
  const titles: Record<ApiPhysioMeasureGroup, string> = { rom: BODY.includes(area) ? t("romOf", { area: ta(area as "knee") }) : t("rom"), strength: tg("strength"), function: tg("function") }
  const th = "h-10 px-3 text-start text-xs font-medium text-muted-foreground first:ps-4"
  const td = "px-3 py-3 align-middle first:ps-4"
  return (
    <PtCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          {titles[g.group]}
          {g.session !== null && <SessionChip n={g.session} />}
        </span>
      }
      action={
        <span className="hidden max-w-[50%] text-end text-xs text-muted-foreground md:block">
          <bdi>{text}</bdi>
        </span>
      }
    >
      <p className="-mt-2 text-xs text-muted-foreground md:hidden">
        <bdi>{text}</bdi>
      </p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead className="bg-muted">
            <tr>
              {(["measure", "result", "trend", "unit", "goal", "start"] as const).map((k) => (
                <th key={k} className={th}>
                  {t(`col.${k}`)}
                </th>
              ))}
              {onVoid && (
                <th className={th}>
                  <span className="sr-only">{ts("mistake")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((m) => (
              <tr key={`${m.type_id}-${m.side}`} className={cn("border-t", m.trend === "above" && "bg-destructive-soft")}>
                <td className={cn(td, "text-foreground")}>
                  {name(m)}
                  {m.side && ` · ${ts(`sides.${m.side}`)}`}
                </td>
                <td className={cn(td, "text-base font-semibold tabular-nums", m.trend && TREND_TEXT[m.trend])}>
                  <bdi dir="ltr">{m.result.value}</bdi>
                </td>
                <td className={td}>{m.trend ? <TrendChip trend={m.trend} /> : "—"}</td>
                <td className={cn(td, "text-muted-foreground")}>
                  <bdi>{m.unit ?? "—"}</bdi>
                </td>
                <td className={cn(td, "text-muted-foreground tabular-nums")}>
                  <bdi dir="ltr">{m.goal ?? "—"}</bdi>
                </td>
                <td className={cn(td, "text-xs text-muted-foreground tabular-nums")}>
                  <bdi dir="ltr">{m.start}</bdi>
                </td>
                {onVoid && (
                  <td className={cn(td, "text-end")}>
                    <Button variant="ghost" size="icon-sm" onClick={() => onVoid(m)} aria-label={`${ts("mistake")} · ${name(m)}`} title={ts("mistake")}>
                      <Icon name="close-circle" size={20} />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PtCard>
  )
}

/** The tests of an athlete that have no result yet, + Add measure. */
function PlannedCard({ planned, add }: { planned: ApiPhysioMeasures["planned"]; add: React.ReactNode }) {
  const t = useTranslations("physiotherapy.plan.measures")
  const name = useApiName()
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4 md:p-5" aria-label={t("planned")}>
      {planned.length === 0 ? (
        <div className="flex justify-end">{add}</div>
      ) : (
        <ul className="flex flex-col">
          {planned.map((x, i) => (
            <li key={x.type_id} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
              <Icon name="timer-1" size={20} className="shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{name(x)}</span>
              {i === 0 && add}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
