"use client"

import * as React from "react"
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { patientHref } from "@/modules/patients/href"
import { PREVIOUS_PLANS, PT_TODAY } from "../data"
import { RedFlagDialog } from "../dialogs/red-flag"
import { SendReportDialog } from "../dialogs/send-report"
import { SignSendDialog } from "../dialogs/sign-send"
import { StartSessionDialog } from "../dialogs/start-session"
import { PHYSIO_HREF, PLAN_TABS, planHref, type PlanTab } from "../href"
import { planStatus, reportDue } from "../machine"
import { KvRow, Latin, PtCard, PtChip, TypeChip, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { latestSession, usePlans, useSessions } from "../store"
import { usePtText } from "../text"
import type { PlanOfCare, Session } from "../types"

export type DialogKind = "start" | "redFlag" | "sign" | "send"
type Ctx = { plan: PlanOfCare; session?: Session; tab: PlanTab; open: (kind: DialogKind, sessionId?: string) => void }
const Context = React.createContext<Ctx | null>(null)

export function usePlanPage(): Ctx {
  const c = React.useContext(Context)
  if (!c) throw new Error("usePlanPage outside PlanFrame")
  return c
}

export function useSegmentTab(): PlanTab {
  const seg = useSelectedLayoutSegment()
  return (PLAN_TABS as readonly string[]).includes(seg ?? "") ? (seg as PlanTab) : "assessment"
}

/**
 * Plan of care page frame (`/physiotherapy/plan[/notes|/prescriptions|/food|/report]?no=PT-0242`): header
 * "Physiotherapy" over "PT-0242 · Fahad Al-Otaibi" (Arabic: name first, code last); mobile: Back · "Plan of care" · ⋯.
 * Hosts the plan dialogs (Start session, Report a red flag, Sign & send, Send report) for every tab.
 */
export function PlanFrame({ children }: { children: React.ReactNode }) {
  const t = useTranslations("physiotherapy.plan")
  const tn = useTranslations("shell.nav")
  const { b } = usePtText()
  const no = useSearchParams().get("no") ?? ""
  const plan = usePlans().find((p) => p.id === no)
  const sessions = useSessions()
  const session = plan ? latestSession(sessions, plan.id) : undefined
  const tab = useSegmentTab()
  const [dialog, setDialog] = React.useState<{ kind: DialogKind; sessionId?: string } | null>(null)
  const open = React.useCallback((kind: DialogKind, sessionId?: string) => setDialog({ kind, sessionId }), [])
  const value = React.useMemo(() => (plan ? { plan, session, tab, open } : null), [plan, session, tab, open])

  if (!plan || !value) {
    return <PlanNotFound />
  }

  const close = (o: boolean) => !o && setDialog(null)
  const sid = dialog?.sessionId ?? session?.id
  return (
    <Context.Provider value={value}>
      <PageTitle title={t("title", { no: plan.id, name: b(plan.patient.name) })} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} back={PHYSIO_HREF} />
      <MobileBar plan={plan} session={session} open={open} />
      {children}
      {dialog?.kind === "start" && sid && <StartSessionDialog sessionId={sid} onOpenChange={close} />}
      {dialog?.kind === "redFlag" && sid && <RedFlagDialog sessionId={sid} onOpenChange={close} />}
      {dialog?.kind === "sign" && <SignSendDialog planId={plan.id} onOpenChange={close} />}
      {dialog?.kind === "send" && <SendReportDialog planId={plan.id} onOpenChange={close} />}
    </Context.Provider>
  )
}

/** An unknown plan, one of another group or one out of the user's reach. */
export function PlanNotFound() {
  const t = useTranslations("physiotherapy.plan")
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="activity"
          title={t("notFound")}
          description={t("notFoundText")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={PHYSIO_HREF}>
                <Icon name="arrow-left" size={16} />
                {t("backToList")}
              </Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}

/** Page body of a plan tab: tabs row (+ the tab's actions), the plan header, then the content (with the side cards when `side`). */
export function PlanPage({ actions, side, children }: { actions?: React.ReactNode; side?: boolean; children: React.ReactNode }) {
  const { plan, tab } = usePlanPage()
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst className="md:flex-row md:items-center md:*:last:ms-auto" tabs={<PlanTabs active={tab} no={plan.id} />} actions={actions} />
      <PlanHeader plan={plan} />
      {side ? (
        <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4 md:gap-6">{children}</div>
          <PlanSide plan={plan} />
        </div>
      ) : (
        children
      )}
    </PageContainer>
  )
}

const TAB_ICON: Record<PlanTab, "chart-2" | "note-2" | "clipboard-text" | "health" | "document-text"> = {
  assessment: "chart-2",
  notes: "note-2",
  prescriptions: "clipboard-text",
  food: "health",
  report: "document-text",
}

function MobileBar({ plan, session, open }: { plan: PlanOfCare; session?: Session; open: Ctx["open"] }) {
  const running = session && (session.status === "in_session" || session.status === "checked_in")
  return <PlanMobileBar no={plan.id} onRedFlag={running && ptCan("redFlag") ? () => open("redFlag", session!.id) : undefined} />
}

/** Phone: Back, "Plan of care" and a menu with the tabs, the steps that have no button there (`more`) and, while a session runs, Report a red flag. */
export function PlanMobileBar({ no, tabs = true, more = [], onRedFlag }: { no: string; tabs?: boolean; more?: ActionItem[]; onRedFlag?: () => void }) {
  const t = useTranslations("physiotherapy.plan")
  return (
    <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
      <Button variant="ghost" size="icon" asChild>
        <Link href={PHYSIO_HREF} aria-label={t("back")}>
          <Icon name="arrow-left" size={24} />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("mobileTitle")}</h1>
      {tabs && (
        <ActionMenu
          title={no}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[
            PLAN_TABS.map((k) => ({ key: k, icon: TAB_ICON[k], label: t(`tabs.${k}`), href: planHref(no, k) })),
            more,
            ...(onRedFlag ? [[{ key: "flag", icon: "danger" as const, label: t("redFlag"), onSelect: onRedFlag, destructive: true }]] : []),
          ]}
        />
      )}
    </div>
  )
}

/** Plan tabs Assessment & progress · Session notes · Prescriptions · Food plan · Progress report. */
export function PlanTabs({ active, no }: { active: PlanTab; no: string }) {
  const t = useTranslations("physiotherapy.plan.tabs")
  return (
    <nav aria-label={t("label")} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      <div className="inline-flex items-center gap-0.5 rounded-lg bg-muted p-[3px]">
        {PLAN_TABS.map((key) => {
          const on = key === active
          return (
            <Link
              key={key}
              href={planHref(no, key)}
              data-flow={`pt-tab-${key}`}
              aria-current={on ? "page" : undefined}
              data-state={on ? "active" : "inactive"}
              className={cn(
                "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-[color,background-color,box-shadow]",
                "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
              )}
            >
              {t(key)}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

type StepKey = "referred" | "assessed" | "sessions" | "session" | "report" | "discharge"
type StepState = "done" | "now" | "todo"
export type PlanStep = { key: StepKey; state: StepState; label: string; sub: string }

/** Week n of the plan (from the surgery / start week when the plan has one). */
function weekOf(p: PlanOfCare) {
  if (p.week) return p.week
  const days = Math.max(0, (Date.parse(PT_TODAY) - Date.parse(p.startDate)) / 864e5)
  return Math.floor(days / 7) + 1
}

/**
 * Widget / Plan of Care Header: avatar, patient (link to the patient file), "42 y · male · MRN · payer",
 * "PT-no · referred by … · clinic · therapist …"; tags type · Session n of N · Report due / Paused; the 6-step stepper
 * (Referred → Assessed → Sessions 1–5 → Session 6 → Progress report → Discharge). Wide (from 896px): labels and
 * weeks under every step; compact: dots, the current step's label, then "Step n of 6 · …".
 */
export function PlanHeader({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan")
  const { b, age, doctorName, staffName } = usePtText()
  const sessions = useSessions()
  const linked = p.patient.patientId && isModuleEnabled("patients")
  const name = b(p.patient.name)
  const sub = { age: age(p.patient), sex: t(`sex.${p.patient.sex}`), mrn: ltrRun(p.patient.mrn) }
  const k = p.sessionsUsed
  const due = reportDue(p)
  const status = planStatus(p)
  const today = sessions.find((s) => s.planId === p.id && s.n === k && s.start.slice(0, 10) === PT_TODAY)
  const w = weekOf(p)
  const steps: PlanStep[] = [
    { key: "referred", state: "done", label: t("step.referred"), sub: t("step.week", { n: 0 }) },
    { key: "assessed", state: k >= 1 ? "done" : "now", label: t("step.assessed"), sub: t("step.week", { n: 1 }) },
    { key: "sessions", state: k >= 2 ? "done" : "todo", label: k >= 3 ? t("step.sessionsRange", { to: k - 1 }) : t("step.sessions"), sub: w > 2 ? t("step.weeks", { to: w - 1 }) : t("step.week", { n: 1 }) },
    { key: "session", state: k >= 1 ? (due || status === "completed" || today?.status === "done" ? "done" : "now") : "todo", label: t("step.session", { n: Math.max(1, k) }), sub: today ? t("step.today") : t("step.week", { n: w }) },
    { key: "report", state: due ? "now" : p.lastReportAt > 0 ? "done" : "todo", label: t("step.report"), sub: "" },
    { key: "discharge", state: status === "completed" || status === "discharged" ? "done" : "todo", label: t("step.discharge"), sub: "" },
  ]
  return (
    <PlanHeaderView
      initials={p.patient.initials}
      name={name}
      href={linked ? patientHref(p.patient.patientId!) : undefined}
      sub={p.patient.payer ? t("sub.payer", { ...sub, payer: b(p.patient.payer) }) : t("sub.cash", sub)}
      line={t("line", { no: ltrRun(p.id), doctor: doctorName(p.referral.doctorId), clinic: b(p.referral.clinic), therapist: staffName(p.therapistId) })}
      chips={
        <>
          <TypeChip type={p.type} />
          <StatusBadge tone="warning">{t("sessionOf", { n: Math.max(1, k), of: p.sessionsPlanned })}</StatusBadge>
          {status === "paused" && <StatusBadge tone="destructive">{t(p.pausedReason === "red_flag" ? "pausedFlag" : "paused")}</StatusBadge>}
          {due && status !== "paused" && <StatusBadge tone="destructive">{t("reportDue")}</StatusBadge>}
        </>
      }
      steps={steps}
    />
  )
}

/** The header as drawn: who, the plan line, the tags and the 6-step stepper. The caller works out the texts and the steps. */
export function PlanHeaderView({ initials, name, href, sub, line, chips, steps }: { initials: string; name: string; href?: string; sub: React.ReactNode; line: React.ReactNode; chips: React.ReactNode; steps: PlanStep[] }) {
  const t = useTranslations("physiotherapy.plan")
  const nowIdx = steps.findIndex((s) => s.state === "now")

  return (
    <section className="@container/oh flex flex-col gap-4 rounded-xl border bg-card p-5 @4xl/oh:gap-5">
      <div className="flex flex-col gap-4 @4xl/oh:flex-row @4xl/oh:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar className="size-10 @4xl/oh:size-12">
            <AvatarFallback className="@4xl/oh:text-sm">{initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col gap-1">
            {href ? (
              <Link href={href} className="w-fit rounded-sm text-lg font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 @4xl/oh:text-xl">
                {name}
              </Link>
            ) : (
              <span className="text-lg font-semibold @4xl/oh:text-xl">{name}</span>
            )}
            <span className="text-sm text-muted-foreground tabular-nums">
              <bdi>{sub}</bdi>
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              <bdi>{line}</bdi>
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">{chips}</div>
      </div>

      <ol className="flex">
        {steps.map((s, i) => (
          <li key={s.key} className={cn("flex min-w-0 flex-col gap-1.5", i < steps.length - 1 ? "flex-1" : "shrink-0")} aria-current={s.state === "now" ? "step" : undefined}>
            <div className="flex items-center gap-1.5">
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full",
                  s.state === "done" && "bg-success text-primary-foreground",
                  s.state === "now" && "bg-primary",
                  s.state === "todo" && "border bg-muted"
                )}
              >
                {s.state === "done" && (
                  <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                    <path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                {s.state === "now" && <span className="size-2 rounded-full bg-primary-foreground" />}
              </span>
              {i < steps.length - 1 && <span className={cn("h-0.5 flex-1 rounded-full", s.state === "done" ? "bg-success" : "bg-border")} />}
            </div>
            <span className={cn("text-xs font-medium", s.state === "todo" ? "text-muted-foreground" : "text-foreground", s.state !== "now" && "hidden @4xl/oh:block")}>
              {s.label}
              <span className="sr-only">{s.state === "done" ? " ✓" : ""}</span>
            </span>
            {s.sub && <span className="hidden text-xs text-muted-foreground tabular-nums @4xl/oh:block">{s.sub}</span>}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground @4xl/oh:hidden">{t("stepOf", { n: nowIdx === -1 ? 6 : nowIdx + 1, text: nowIdx === -1 ? t("allDone") : steps[nowIdx].label })}</p>
    </section>
  )
}

/** Widget / Plan Side: Referral details (diagnosis, surgery, medicines, allergies, payer, the doctor's note) and Previous plans. */
export function PlanSide({ plan: p }: { plan: PlanOfCare }) {
  const t = useTranslations("physiotherapy.plan.side")
  const { b, doctorName } = usePtText()
  const dates = useDates()
  const history = PREVIOUS_PLANS[p.patient.mrn] ?? []
  const linked = p.patient.patientId && isModuleEnabled("patients")
  const r = p.referral
  return (
    <div className="flex min-w-0 flex-col gap-4 md:gap-6">
      <PtCard title={t("referral")} text={t("referralText", { doctor: doctorName(r.doctorId) })}>
        <dl className="flex flex-col">
          <KvRow label={t("diagnosis")}>
            {b(r.diagnosis)} · <Latin>{r.icd}</Latin>
          </KvRow>
          {r.surgery && <KvRow label={t("surgery")}>{b(r.surgery)}</KvRow>}
          <KvRow label={t("medicines")}>{r.medicines ? b(r.medicines) : "—"}</KvRow>
          <KvRow label={t("allergies")}>{r.allergies ? b(r.allergies) : t("noneKnown")}</KvRow>
          <KvRow label={t("payer")}>{p.insurer ? (p.approvedSessions !== undefined ? t("approved", { payer: b(p.insurer), n: p.approvedSessions }) : b(p.insurer)) : t("cash")}</KvRow>
        </dl>
        {r.note && (
          <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
            <span className="text-xs font-medium text-foreground">{doctorName(r.doctorId)}</span>
            <span className="text-xs text-muted-foreground">{b(r.note)}</span>
          </div>
        )}
      </PtCard>

      <PtCard
        title={t("history")}
        text={t("historyText")}
        action={
          linked && (
            <Button variant="outline" size="sm" asChild>
              <Link href={patientHref(p.patient.patientId!)}>
                {t("all")}
                <Icon name="arrow-right-1" size={20} />
              </Link>
            </Button>
          )
        }
      >
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {history.map((h) => (
              <li key={h.no} className="flex flex-col gap-0.5">
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {dates.monthYear(h.at)} · <Latin>{h.no}</Latin>
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{b(h.text)}</bdi>
                </span>
              </li>
            ))}
          </ul>
        )}
      </PtCard>
    </div>
  )
}

/** "Session 6" success chip for the measure cards. */
export function SessionChip({ n }: { n: number }) {
  const t = useTranslations("physiotherapy.plan")
  return <PtChip tone="success">{t("sessionN", { n })}</PtChip>
}
