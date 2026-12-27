"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { BOARD, B, SPECIALTY_DOT, THERAPISTS, THERAPIST_ROOM, minsBetween, timeOf } from "./data"
import { StartSessionDialog } from "./dialogs/start-session"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF, planHref } from "./href"
import { sessionEnds } from "./machine"
import { BoardBadge, DOT_BG, DotLabel, PtCard, TypeChip, ltrRun } from "./parts"
import { ptCan } from "./roles"
import { usePlans, useSessions } from "./store"
import { usePtText } from "./text"
import type { Bi } from "@/lib/mock/bi"
import type { Session } from "./types"

/** Before the first session: what reception tells patients before they come. */
const BEFORE: { tone: string; title: Bi; text: Bi }[] = [
  { tone: "sky", title: B("Wear loose clothes", "البس ملابس واسعة"), text: B("Shorts or sportswear · trainers", "شورت أو ملابس رياضة · جزمة رياضية") },
  { tone: "red", title: B("Bring your reports", "جيب تقاريرك"), text: B("X-ray, MRI and surgery notes", "الأشعة والرنين وتقرير العملية") },
  { tone: "amber", title: B("Eat light", "كل شي خفيف"), text: B("A light meal 2 h before", "وجبة خفيفة قبل بساعتين") },
  { tone: "bg-green-500", title: B("Pain medicine", "دواء الألم"), text: B("Take it as usual · tell us the dose", "خذه مثل العادة · وقل لنا الجرعة") },
  { tone: "violet", title: B("Brace or sling", "الدعامة أو المعلّق"), text: B("Bring it with you", "جيبه معك") },
  { tone: "gray", title: B("Arrive early", "تعال بدري"), text: B("10 min before · for the pain score", "قبل بـ 10 دقايق · عشان نقيس الألم") },
]

/** Needs attention: today's issues (missed, handled during a session, plan ending). */
const ISSUES: { name: Bi; tone: "warning" | "success" | "neutral"; badge: Bi; text: Bi }[] = [
  { name: B("Mona Al-Qahtani", "منى القحطاني"), tone: "warning", badge: B("Rebook", "احجز من جديد"), text: B("Missed 10:20 · knee arthritis", "ما حضرت 10:20 · خشونة الركبة") },
  { name: B("Badr Al-Otaibi", "بدر العتيبي"), tone: "success", badge: B("Handled 09:50", "انحلّت 09:50"), text: B("Dizzy after balance work", "دوخة بعد تمارين التوازن") },
  { name: B("Hind Al-Zahrani", "هند الزهراني"), tone: "neutral", badge: B("Doctor told", "انبلّغ الطبيب"), text: B("Plan ending · report due", "الخطة بتخلص · التقرير مستحق") },
]

/**
 * Physiotherapy · Therapists: Waiting room (tickets, program, chips, waiting time, Start session; Call next), Therapists
 * today (patient, focus, started, ends, status — live sessions override the board), Needs attention and "Before the
 * first session".
 */
export function Therapists() {
  const t = useTranslations("physiotherapy.therapists")
  const tn = useTranslations("shell.nav")
  const { b } = usePtText()
  const sessions = useSessions()
  const plans = usePlans()
  const queue = sessions.filter((s) => s.status === "checked_in").sort((a, z) => (a.ticket ?? "").localeCompare(z.ticket ?? ""))
  const [starting, setStarting] = React.useState<string | null>(null)
  const call = () => {
    const s = queue[0]
    const p = s && plans.find((x) => x.id === s.planId)
    if (!s || !p) return
    toast.success(t("called", { name: b(p.patient.name) }), { description: <bdi>{t("calledText", { ticket: ltrRun(s.ticket ?? ""), room: b(THERAPIST_ROOM[s.therapistId] ?? B("Room 3", "غرفة 3")) })}</bdi> })
  }
  return (
    <PhysioFrame
      actions={
        <>
          <Button variant="outline" onClick={() => toast.success(t("printed"), { description: t("printedText", { n: THERAPISTS.length }) })}>
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
          {ptCan("session") && (
            <Button onClick={() => queue[0] && setStarting(queue[0].id)} disabled={!queue.length}>
              <Icon name="activity" size={24} />
              {t("next")}
            </Button>
          )}
        </>
      }
    >
      <PageTitle title={t("pageTitle")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <WaitingRoom queue={queue} onStart={setStarting} onCall={call} />
          <Board />
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <PtCard title={t("attention")} text={t("attentionText", { n: ISSUES.length })}>
            <ul className="flex flex-col gap-4">
              {ISSUES.map((x) => (
                <li key={x.name.en} className="flex items-start gap-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">{b(x.name)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{b(x.text)}</span>
                  </div>
                  <StatusBadge tone={x.tone}>{b(x.badge)}</StatusBadge>
                </li>
              ))}
            </ul>
          </PtCard>
          <BeforeFirstSession />
        </div>
      </div>
      {starting && <StartSessionDialog sessionId={starting} onOpenChange={(o) => !o && setStarting(null)} />}
    </PhysioFrame>
  )
}

/** The six fixed tips; the page on the API shows the same card. */
export function BeforeFirstSession() {
  const t = useTranslations("physiotherapy.therapists")
  const { b } = usePtText()
  return (
    <PtCard title={t("before")} text={t("beforeText")}>
      <ol className="flex flex-col gap-3">
        {BEFORE.map((x, i) => (
          <li key={x.title.en} className="flex items-start gap-3">
            <span className="w-4 pt-0.5 text-xs text-muted-foreground tabular-nums">{i + 1}</span>
            <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT_BG[x.tone] ?? x.tone)} />
            <div className="flex min-w-0 flex-col">
              <span className="text-sm font-medium text-foreground">{b(x.title)}</span>
              <span className="text-xs text-muted-foreground">{b(x.text)}</span>
            </div>
          </li>
        ))}
      </ol>
    </PtCard>
  )
}

function WaitingRoom({ queue, onStart, onCall }: { queue: Session[]; onStart: (id: string) => void; onCall: () => void }) {
  const t = useTranslations("physiotherapy.therapists")
  const { b } = usePtText()
  const plans = usePlans()
  return (
    <PtCard
      title={t("waiting")}
      text={t("waitingText", { n: queue.length })}
      action={
        queue.length > 0 && (
          <Button variant="outline" size="sm" onClick={onCall}>
            <Icon name="call-calling" size={20} />
            {t("callNext")}
          </Button>
        )
      }
    >
      {queue.length === 0 ? (
        <EmptyState icon="people" title={t("empty")} description={t("emptyText")} className="py-8" />
      ) : (
        <ul className="flex flex-col" data-tour="list">
          {queue.map((s, i) => {
            const p = plans.find((x) => x.id === s.planId)
            if (!p) return null
            const wait = minsBetween(s.checkedInAt ?? s.start)
            const long = i === 0 && wait >= 9
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 border-b py-3.5 first:pt-0 last:border-b-0 last:pb-0 sm:flex-nowrap">
                <span className={cn("flex h-10 w-13 shrink-0 items-center justify-center rounded-md text-sm font-medium tabular-nums", long ? "bg-destructive-soft text-destructive" : "bg-muted text-foreground")}>
                  <bdi dir="ltr">{s.ticket}</bdi>
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
                    <Link href={planHref(p.id)} className="rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {b(p.patient.name)}
                    </Link>
                    {p.type !== "clinic" && <TypeChip type={p.type} />}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>
                      {ltrRun(p.id)} · {p.program.map(b).join(t("sep"))}
                      {p.week ? t("week", { n: p.week }) : ""}
                    </bdi>
                  </span>
                  {s.chips && (
                    <span className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                      {s.chips.map((c) => (
                        <DotLabel key={c.text.en} tone={c.tone}>
                          {b(c.text)}
                        </DotLabel>
                      ))}
                    </span>
                  )}
                </div>
                <div className="flex w-20 shrink-0 flex-col text-xs">
                  <span className="text-muted-foreground">{t("waitingFor")}</span>
                  <span className={cn("text-sm tabular-nums", long ? "font-medium text-destructive" : "text-foreground")}>{t("min", { n: wait })}</span>
                </div>
                {ptCan("session") && (
                  <Button size="sm" variant={i === 0 ? "default" : "outline"} onClick={() => onStart(s.id)} className="max-sm:w-full">
                    {t("start")}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </PtCard>
  )
}

/** Therapists today: the drawn board, with live in-session rows taking over. */
function Board() {
  const t = useTranslations("physiotherapy.therapists")
  const tsp = useTranslations("physiotherapy.specialty")
  const { b, staffName } = usePtText()
  const sessions = useSessions()
  const plans = usePlans()
  const rows = THERAPISTS.map((x) => {
    const live = sessions.find((s) => s.therapistId === x.key && s.status === "in_session")
    const p = live && plans.find((y) => y.id === live.planId)
    if (live && p) return { key: x.key, patient: b(p.patient.name), started: timeOf(live.startedAt ?? live.start), ends: timeOf(sessionEnds(live)), status: "in_session" as const, specialty: x.specialty }
    const d = BOARD[x.key]
    // The board row of a session that has ended since (signed, red flag) shows the therapist free.
    const linked = d.sessionId ? sessions.find((s) => s.id === d.sessionId) : undefined
    if (linked && linked.status !== "in_session") return { key: x.key, patient: "—", started: "—", ends: "—", status: "free" as const, specialty: x.specialty }
    return { key: x.key, patient: d.patient ? b(d.patient) : "—", started: d.started ?? "—", ends: d.ends ?? "—", status: d.status, specialty: x.specialty }
  })
  const inSession = rows.filter((r) => r.status === "in_session").length
  const leave = rows.filter((r) => r.status === "leave").length
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <PtCard
      title={t("today")}
      text={t("todayText", { n: rows.length, busy: inSession, leave })}
      action={
        <Button variant="outline" size="sm" onClick={() => toast.message(t("schedule"), { description: t("scheduleText") })}>
          <Icon name="calendar-edit" size={20} />
          {t("schedule")}
        </Button>
      }
    >
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[600px] border-collapse text-sm">
          <thead className="bg-muted">
            <tr>
              <th className={th}>{t("col.therapist")}</th>
              <th className={th}>{t("col.patient")}</th>
              <th className={th}>{t("col.focus")}</th>
              <th className={th}>{t("col.started")}</th>
              <th className={th}>{t("col.ends")}</th>
              <th className={th}>{t("col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t">
                <td className={cn(td, "text-xs font-medium text-foreground")}>{staffName(r.key)}</td>
                <td className={cn(td, "text-foreground")}>{r.patient}</td>
                <td className={td}>
                  <DotLabel tone={SPECIALTY_DOT[r.specialty]}>{tsp(r.specialty)}</DotLabel>
                </td>
                <td className={cn(td, "tabular-nums")}>{r.started}</td>
                <td className={cn(td, "tabular-nums")}>{r.ends}</td>
                <td className={td}>
                  <BoardBadge status={r.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PtCard>
  )
}

