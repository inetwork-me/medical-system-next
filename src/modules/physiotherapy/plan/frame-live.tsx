"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { ApiError, getPhysioPlan, resumePhysioPlan, type ApiPhysioName, type ApiPhysioPlanFrame } from "@/lib/api"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { PHYSIO_HREF, type PlanTab } from "../href"
import { KvRow, Latin, Notice, PtCard, SessionBadge, TypeChip, ltrRun } from "../parts"
import { usePtText } from "../text"
import { CARE_TYPE } from "../today-source"
import { PlanHeaderView, PlanMobileBar, PlanNotFound, PlanTabs, useSegmentTab, type PlanStep } from "./frame"

const StartSessionLive = dynamic(() => import("../dialogs/start-session-live").then((m) => m.StartSessionLive), { ssr: false })
const BookSessionsLive = dynamic(() => import("../dialogs/plan-steps-live").then((m) => m.BookSessionsLive), { ssr: false })
const PausePlanLive = dynamic(() => import("../dialogs/plan-steps-live").then((m) => m.PausePlanLive), { ssr: false })
const ClearFlagLive = dynamic(() => import("../dialogs/plan-steps-live").then((m) => m.ClearFlagLive), { ssr: false })
const DischargeLive = dynamic(() => import("../dialogs/plan-steps-live").then((m) => m.DischargeLive), { ssr: false })

export type PlanStepKind = "start" | "book" | "pause" | "clear" | "discharge"
type Ctx = {
  plan: ApiPhysioPlanFrame
  tab: PlanTab
  open: (kind: PlanStepKind) => void
  /** Show the frame a step answered with. */
  apply: (plan: ApiPhysioPlanFrame) => void
  /** Read the frame again, keeping what is on the screen. */
  refresh: () => void
}
const Context = React.createContext<Ctx | null>(null)

export function usePlanLive(): Ctx {
  const c = React.useContext(Context)
  if (!c) throw new Error("usePlanLive outside PlanFrameLive")
  return c
}

/** A name of the API in the language of the page. */
export function useApiName() {
  const { ar } = usePtText()
  return (n: ApiPhysioName) => (ar ? n.name_ar : n.name_en)
}

/** The day of an instant on the clinic's clock. */
export const riyadhDay = (at: string) => riyadhToday(Date.parse(at))

/** "Sunday 3 Jan 09:15" of a booking. */
export function useWhen() {
  const dates = useDates()
  return (at: string) => `${dates.weekdayLong(riyadhDay(at))} ${dates.dayMonth(riyadhDay(at))} ${ltrRun(riyadhTime(at))}`
}

/** The sessions that still have no booking: a missed or cancelled one leaves its place. */
export const sessionsLeft = (p: ApiPhysioPlanFrame) => Math.max(0, p.sessions_planned - p.sessions.filter((s) => s.status !== "missed" && s.status !== "cancelled").length)
const isOpen = (p: ApiPhysioPlanFrame) => p.status === "active" || p.status === "paused"

/**
 * Plan of care page frame on the real API: one read that the five tabs share, so a change of tab reads nothing again. Every step (book, pause,
 * resume, clear, discharge) answers with the new frame. Who may not read clinical parts sees the header, the sessions and the booking.
 */
export function PlanFrameLive({ children }: { children: React.ReactNode }) {
  const t = useTranslations("physiotherapy.plan")
  const tn = useTranslations("shell.nav")
  const tcm = useTranslations("common")
  const name = useApiName()
  const no = (useSearchParams().get("no") ?? "").trim()
  const tab = useSegmentTab()
  const mayClinical = useHolds("physiotherapy.clinical.view")
  const [got, setGot] = React.useState<{ no: string; plan: ApiPhysioPlanFrame } | null>(null)
  const [failed, setFailed] = React.useState<{ no: string; missing: boolean } | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [dialog, setDialog] = React.useState<PlanStepKind | null>(null)
  const plan = got && got.no === no ? got.plan : null
  const steps = usePlanSteps(plan, setDialog)

  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getPhysioPlan(no, ctl.signal).then(
      ({ data }) => {
        setGot({ no, plan: data })
        setFailed(null)
      },
      (e: unknown) => {
        if (!ctl.signal.aborted) setFailed({ no, missing: e instanceof ApiError && e.status === 404 })
      }
    )
    return () => ctl.abort()
  }, [no, attempt])

  const apply = React.useCallback((p: ApiPhysioPlanFrame) => setGot({ no, plan: p }), [no])
  const refresh = React.useCallback(() => setAttempt((n) => n + 1), [])
  const value = React.useMemo<Ctx | null>(() => (plan ? { plan, tab, open: setDialog, apply, refresh } : null), [plan, tab, apply, refresh])

  if (!no || (failed?.no === no && failed.missing)) return <PlanNotFound />

  const crumbs = [{ label: tn("physiotherapy"), href: PHYSIO_HREF }]
  if (!plan || !value) {
    return (
      <>
        <PageTitle title={no} crumbs={crumbs} back={PHYSIO_HREF} />
        <PlanMobileBar no={no} tabs={mayClinical} />
        <PageContainer>
          {mayClinical && <PageHeader mobileTabsFirst tabs={<PlanTabs active={tab} no={no} />} />}
          {failed?.no === no ? (
            <div className="rounded-xl border bg-card">
              <EmptyState
                icon="danger"
                title={t("loadFailed")}
                description={t("loadFailedText")}
                className="py-16"
                actions={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFailed(null)
                      refresh()
                    }}
                  >
                    {tcm("actions.tryAgain")}
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="flex flex-col gap-4 md:gap-6" role="status" aria-label={t("loading")}>
              <Skeleton className="h-44 w-full rounded-xl" />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          )}
        </PageContainer>
      </>
    )
  }

  const step = { plan, onOpenChange: (o: boolean) => !o && setDialog(null), onDone: apply, onChanged: refresh }
  return (
    <Context.Provider value={value}>
      <PageTitle title={t("title", { no: plan.no, name: name(plan.patient) })} crumbs={crumbs} back={PHYSIO_HREF} />
      <PlanMobileBar no={plan.no} tabs={plan.can.clinical} more={plan.can.clinical ? steps : []} />
      {plan.can.clinical ? children : <PlanSchedule />}
      {dialog === "start" && plan.current && <StartSessionLive session={plan.current} onOpenChange={step.onOpenChange} onDone={refresh} onChanged={refresh} />}
      {dialog === "book" && <BookSessionsLive {...step} />}
      {dialog === "pause" && <PausePlanLive {...step} />}
      {dialog === "clear" && <ClearFlagLive {...step} />}
      {dialog === "discharge" && <DischargeLive {...step} />}
    </Context.Provider>
  )
}

/** Page body of a plan tab: tabs row (+ the tab's actions), the plan header, then the content (with the side cards when `side`). */
export function PlanPageLive({ actions, side, children }: { actions?: React.ReactNode; side?: boolean; children: React.ReactNode }) {
  const { plan, tab } = usePlanLive()
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<PlanTabs active={tab} no={plan.no} />} actions={actions} />
      <Header p={plan} />
      {side ? (
        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4 md:gap-6">{children}</div>
          <Side p={plan} />
        </div>
      ) : (
        children
      )}
    </PageContainer>
  )
}

/** A tab that is not on the API yet: the real header, and the word that the tab is not there. Never sample data. */
export function PlanTabOff() {
  const tc = useTranslations("common.availability")
  return (
    <PlanPageLive>
      <div className="rounded-xl border bg-card">
        <EmptyState icon="activity" title={tc("notAvailable")} className="py-16" />
      </div>
    </PlanPageLive>
  )
}

/** The steps without a button of their own on the drawn page: Book the next sessions and Discharge. */
function usePlanSteps(p: ApiPhysioPlanFrame | null, open: (kind: PlanStepKind) => void): ActionItem[] {
  const tb = useTranslations("physiotherapy.book")
  const td = useTranslations("physiotherapy.discharge")
  if (!p) return []
  const items: ActionItem[] = []
  if (p.can.book && p.status === "active" && sessionsLeft(p) > 0) items.push({ key: "book", icon: "calendar-add", label: tb("title"), onSelect: () => open("book") })
  if (p.can.manage && isOpen(p)) items.push({ key: "discharge", icon: "tick-circle", label: td("action"), onSelect: () => open("discharge") })
  return items
}

/** "More actions" next to the page buttons; on a phone the same steps are in the menu of the bar. */
export function PlanMore() {
  const t = useTranslations("physiotherapy.plan")
  const { plan, open } = usePlanLive()
  const steps = usePlanSteps(plan, open)
  if (steps.length === 0) return null
  return (
    <ActionMenu
      title={plan.no}
      groups={[steps]}
      trigger={
        <Button variant="outline" size="icon" aria-label={t("more")} className="max-md:hidden">
          <Icon name="more" size={20} />
        </Button>
      }
    />
  )
}

/** Pause plan, or Resume plan when a person paused it. After a red flag Resume is not offered. */
export function PauseToggle() {
  const t = useTranslations("physiotherapy.plan")
  const ts = useTranslations("physiotherapy.planSteps")
  const { plan: p, open, apply, refresh } = usePlanLive()
  const [busy, setBusy] = React.useState(false)
  if (!p.can.manage || !isOpen(p) || p.paused_by_flag) return null

  const resume = async () => {
    setBusy(true)
    try {
      const { data } = await resumePhysioPlan(p.no)
      apply(data)
      toast.success(t("resumed"), { description: t("resumedText") })
    } catch (e) {
      if (e instanceof ApiError && (e.status === 409 || e.reason === "red_flag")) {
        toast.warning(ts("changed"))
        refresh()
      } else toast.error(ts("failed"), { description: ts("failedText"), retry: () => void resume() })
    } finally {
      setBusy(false)
    }
  }
  const paused = p.status === "paused"
  return (
    <Button variant="outline" onClick={() => (paused ? void resume() : open("pause"))} disabled={busy}>
      <Icon name={paused ? "play" : "pause-circle"} size={24} />
      {t(paused ? "resume" : "pause")}
    </Button>
  )
}

/** Week n of the plan, from the day it started. */
function weekOf(p: ApiPhysioPlanFrame) {
  return Math.floor(Math.max(0, (Date.parse(riyadhToday()) - Date.parse(p.starts_on)) / 864e5) / 7) + 1
}

function Header({ p }: { p: ApiPhysioPlanFrame }) {
  const t = useTranslations("physiotherapy.plan")
  const { age } = usePtText()
  const name = useApiName()
  const c = p.clinical
  const k = p.sessions_used
  const w = weekOf(p)
  const closed = p.status === "discharged"
  const due = !!c?.report_due
  const today = p.current?.n === Math.max(1, k)
  const sub = { age: p.patient.age_months === null ? "—" : age({ ageMonths: p.patient.age_months }), sex: t(`sex.${p.patient.sex}`), mrn: ltrRun(p.patient.mrn) }
  const who = (n: ApiPhysioName | null) => (n ? name(n) : "—")
  // The last step is done only when the plan is discharged; until then one step is always the current one.
  const steps: PlanStep[] = [
    { key: "referred", state: "done", label: t("step.referred"), sub: t("step.week", { n: 0 }) },
    { key: "assessed", state: k >= 1 || closed ? "done" : "now", label: t("step.assessed"), sub: t("step.week", { n: 1 }) },
    { key: "sessions", state: k >= 2 || closed ? "done" : "todo", label: k >= 3 ? t("step.sessionsRange", { to: k - 1 }) : t("step.sessions"), sub: w > 2 ? t("step.weeks", { to: w - 1 }) : t("step.week", { n: 1 }) },
    { key: "session", state: closed || due || p.complete ? "done" : k >= 1 ? "now" : "todo", label: t("step.session", { n: Math.max(1, k) }), sub: today ? t("step.today") : t("step.week", { n: w }) },
    { key: "report", state: due ? "now" : c?.report_done ? "done" : "todo", label: t("step.report"), sub: "" },
    { key: "discharge", state: closed ? "done" : p.complete && !due ? "now" : "todo", label: t("step.discharge"), sub: "" },
  ]
  return (
    <PlanHeaderView
      initials={p.patient.initials}
      name={name(p.patient)}
      href={isModuleEnabled("patients") && can("patients") ? patientHref(String(p.patient.id)) : undefined}
      sub={p.payer ? t("sub.payer", { ...sub, payer: name(p.payer) }) : t("sub.cash", sub)}
      line={t("line", { no: ltrRun(p.no), doctor: who(p.doctor), clinic: who(p.clinic), therapist: who(p.therapist) })}
      chips={
        <>
          {c && <TypeChip type={CARE_TYPE[c.care_type]} />}
          <StatusBadge tone="warning">{t("sessionOf", { n: Math.max(1, k), of: p.sessions_planned })}</StatusBadge>
          {p.status === "paused" && <StatusBadge tone="destructive">{t(p.paused_by_flag ? "pausedFlag" : "paused")}</StatusBadge>}
          {due && p.status !== "paused" && <StatusBadge tone="destructive">{t("reportDue")}</StatusBadge>}
          {p.complete && <StatusBadge tone="success">{t("allDone")}</StatusBadge>}
          {closed && <StatusBadge tone="neutral">{t("discharged")}</StatusBadge>}
        </>
      }
      steps={steps}
    />
  )
}

/** Referral details (the plan's own, with the medicines and allergies of the patient's file) and the earlier plans of the group. */
function Side({ p }: { p: ApiPhysioPlanFrame }) {
  const t = useTranslations("physiotherapy.plan.side")
  const tr = useTranslations("physiotherapy")
  const name = useApiName()
  const dates = useDates()
  const c = p.clinical
  if (!c) return null
  const r = c.referral
  const doctor = p.doctor ? name(p.doctor) : "—"
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PtCard title={t("referral")} text={t("referralText", { doctor })}>
        <dl className="flex flex-col">
          <KvRow label={t("diagnosis")}>
            {name(r.diagnosis)} · <Latin>{r.diagnosis.code}</Latin>
          </KvRow>
          {(r.surgery || r.surgery_date) && (
            <KvRow label={t("surgery")}>
              <bdi>{[r.surgery, r.surgery_date && dates.short(r.surgery_date)].filter(Boolean).join(" · ")}</bdi>
            </KvRow>
          )}
          <KvRow label={t("medicines")}>{r.medicines.length ? <bdi>{r.medicines.map(name).join(tr("listSep"))}</bdi> : "—"}</KvRow>
          <KvRow label={t("allergies")}>{r.allergies.length ? <bdi>{r.allergies.join(tr("listSep"))}</bdi> : r.no_known_allergies ? t("noneKnown") : "—"}</KvRow>
          <KvRow label={t("payer")}>{p.payer ? (p.approved ? t("approved", { payer: name(p.payer), n: p.approved }) : name(p.payer)) : t("cash")}</KvRow>
        </dl>
        {r.note && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            <span className="text-xs font-medium text-foreground">{doctor}</span>
            <span className="text-xs whitespace-pre-line text-muted-foreground">
              <bdi>{r.note}</bdi>
            </span>
          </div>
        )}
      </PtCard>

      <PtCard
        title={t("history")}
        text={t("historyText")}
        action={
          isModuleEnabled("patients") &&
          can("patients") && (
            <Button variant="outline" size="sm" asChild>
              <Link href={patientHref(String(p.patient.id))}>
                {t("all")}
                <Icon name="arrow-right-1" size={20} />
              </Link>
            </Button>
          )
        }
      >
        {c.previous.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {c.previous.map((h) => (
              <li key={h.no} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {dates.monthYear(h.starts_on)} · <Latin>{h.no}</Latin>
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{t("historyLine", { diagnosis: name(h.diagnosis), n: h.sessions_used, status: h.status })}</bdi>
                </span>
              </li>
            ))}
          </ul>
        )}
      </PtCard>
    </div>
  )
}

/** For who may not read the clinical parts (reception, or a protected file): the header, the sessions with their status, and the booking of the next ones. */
function PlanSchedule() {
  const t = useTranslations("physiotherapy.plan")
  const tf = useTranslations("records.restrictedFile")
  const { plan: p, open } = usePlanLive()
  const steps = usePlanSteps(p, open)
  const name = useApiName()
  const when = useWhen()
  return (
    <PageContainer>
      <Header p={p} />
      {p.restricted && (
        <Notice tone="warning" title={tf("title")}>
          <bdi>{tf("note", { name: name(p.patient) })}</bdi>
        </Notice>
      )}
      <PtCard
        title={t("step.sessions")}
        action={
          steps.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {steps.map((s) => (
                <Button key={s.key} variant="outline" size="sm" onClick={s.onSelect}>
                  <Icon name={s.icon} size={20} />
                  {s.label}
                </Button>
              ))}
            </div>
          )
        }
      >
        {p.sessions.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noSessions")}</p>
        ) : (
          <ul className="flex flex-col">
            {p.sessions.map((s) => (
              <li key={s.no} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium text-foreground">{t("sessionN", { n: s.n })}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{`${when(s.start_at)} · ${name(s.therapist)}`}</bdi>
                  </span>
                </span>
                <SessionBadge status={s.status} />
              </li>
            ))}
          </ul>
        )}
      </PtCard>
    </PageContainer>
  )
}
