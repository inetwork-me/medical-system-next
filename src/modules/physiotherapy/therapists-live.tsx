"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { createPortal } from "react-dom"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isTabEnabled } from "@/lib/modules"
import {
  callNextPhysioPatient,
  type ApiPhysioAttentionLine,
  type ApiPhysioName,
  type ApiPhysioPlanArea,
  type ApiPhysioSession,
  type ApiPhysioTherapistBoard,
  type ApiPhysioTherapistRow,
  type ApiPhysioWaitingRow,
} from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { minutesSince, riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF } from "./href"
import { BoardBadge, DotLabel, Latin, PtCard, TypeChip, ltrRun } from "./parts"
import { usePtText } from "./text"
import { BeforeFirstSession } from "./therapists"
import { usePhysioTherapists, wholeBoard, type TherapistsSource } from "./therapists-source"
import { CARE_TYPE } from "./today-source"

const StartSessionLive = dynamic(() => import("./dialogs/start-session-live").then((m) => m.StartSessionLive), { ssr: false })
const RebookLive = dynamic(() => import("./dialogs/rebook-live").then((m) => m.RebookLive), { ssr: false })

/** The first ticket turns red from this wait on, as drawn. */
const LONG_WAIT = 9
const DASH = "—"

const AREA_TONE: Record<ApiPhysioPlanArea, string> = {
  shoulder: "amber",
  back_neck: "red",
  hip: "violet",
  ankle: "sky",
  knee: "gray",
  neuro: "gray",
  pediatric: "gray",
  womens_health: "gray",
}

type Open = { step: "start" | "rebook"; session: ApiPhysioSession }

function useNames() {
  const { ar } = usePtText()
  return (n: ApiPhysioName) => (ar ? n.name_ar : n.name_en)
}

/** "Knee rehab, week 3" after the plan number. */
function useProgramText() {
  const t = useTranslations("physiotherapy.therapists")
  const name = useNames()
  return (s: ApiPhysioWaitingRow) => `${ltrRun(s.plan.no)} · ${s.program.map(name).join(t("sep"))}${s.week ? t("week", { n: s.week }) : ""}`
}

/**
 * Physiotherapy · Therapists on the real API: the waiting room (Call next, Start session), the therapists of the branch today, what needs
 * attention and the fixed tips "Before the first session". One call gives the page; it is asked again every 20 seconds while it is visible.
 */
export function TherapistsLive() {
  const t = useTranslations("physiotherapy.therapists")
  const tcm = useTranslations("common")
  const tn = useTranslations("shell.nav")
  const mayRun = useHolds("physiotherapy.sessions.run")
  // The Start session and new-time windows belong to the Today tab: with that tab off the API refuses them.
  const todayOn = isTabEnabled("physiotherapy", "today")
  const mayStart = mayRun && todayOn
  const src = usePhysioTherapists()
  const { board } = src
  const [open, setOpen] = React.useState<Open | null>(null)
  const [printing, setPrinting] = React.useState<ApiPhysioTherapistBoard | null>(null)
  const [preparing, setPreparing] = React.useState(false)
  const next = board?.waiting.next
  const dialog = open && { session: open.session, onOpenChange: (o: boolean) => !o && setOpen(null), onDone: src.refresh, onChanged: src.refresh }

  const print = async () => {
    setPreparing(true)
    try {
      setPrinting(await wholeBoard())
    } catch {
      toast.error(t("printFailed"), { retry: () => void print() })
    } finally {
      setPreparing(false)
    }
  }

  return (
    <PhysioFrame
      counts={board?.tabs}
      actions={
        <>
          <Button variant="outline" onClick={() => void print()} disabled={preparing || printing !== null}>
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
          {mayStart && (
            <Button onClick={() => next && setOpen({ step: "start", session: next })} disabled={!next}>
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
          {!board && src.failed ? (
            <div className="rounded-xl border bg-card p-4 md:p-5">
              <EmptyState
                icon="danger"
                title={t("loadFailed")}
                description={t("loadFailedText")}
                className="py-12"
                actions={
                  <Button variant="outline" size="sm" onClick={src.reload}>
                    {tcm("actions.tryAgain")}
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <WaitingRoom src={src} mayRun={mayRun} onStart={mayStart ? (session) => setOpen({ step: "start", session }) : undefined} />
              <Board rows={board?.therapists ?? null} />
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          {board && board.attention.total > 0 && <Attention src={src} attention={board.attention} onRebook={todayOn ? (session) => setOpen({ step: "rebook", session }) : undefined} />}
          <BeforeFirstSession />
        </div>
      </div>
      {dialog && open?.step === "start" && <StartSessionLive {...dialog} />}
      {dialog && open?.step === "rebook" && <RebookLive {...dialog} />}
      {printing && <PrintedLists board={printing} now={src.now} onDone={() => setPrinting(null)} />}
    </PhysioFrame>
  )
}

function Rows({ n, className }: { n: number; className: string }) {
  const t = useTranslations("physiotherapy.therapists")
  return (
    <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
      {Array.from({ length: n }, (_, i) => (
        <Skeleton key={i} className={cn("w-full", className)} />
      ))}
    </div>
  )
}

/** "Showing 20 of 34" and Show more; nothing when every line is on the screen. */
function More({ shown, total, busy, onMore }: { shown: number; total: number; busy: boolean; onMore: () => void }) {
  const t = useTranslations("physiotherapy.therapists")
  if (shown >= total) return null
  return (
    <footer className="flex items-center gap-3">
      <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown, total })}</span>
      <Button variant="outline" size="sm" onClick={onMore} disabled={busy}>
        {t("showMore")}
      </Button>
    </footer>
  )
}

/* ------------------------------------------------------------------ waiting room */

function WaitingRoom({ src, mayRun, onStart }: { src: TherapistsSource; mayRun: boolean; onStart?: (s: ApiPhysioSession) => void }) {
  const t = useTranslations("physiotherapy.therapists")
  const name = useNames()
  const [calling, setCalling] = React.useState(false)
  const queue = src.board?.waiting

  const call = async () => {
    setCalling(true)
    try {
      const { data: c } = await callNextPhysioPatient()
      if (c) {
        const ticket = ltrRun(c.ticket ?? DASH)
        toast.success(t("called", { name: name(c.patient) }), { description: <bdi>{c.room ? t("calledText", { ticket, room: c.room }) : t("calledNoRoom", { ticket })}</bdi> })
      } else toast.warning(t("nobodyToCall"))
      src.refresh()
    } catch {
      toast.error(t("callFailed"), { description: t("callFailedText"), retry: () => void call() })
    } finally {
      setCalling(false)
    }
  }

  return (
    <PtCard
      title={t("waiting")}
      text={queue && t("waitingText", { n: queue.total })}
      action={
        mayRun &&
        !!queue?.total && (
          <Button variant="outline" size="sm" onClick={() => void call()} disabled={calling}>
            <Icon name="call-calling" size={20} />
            {t("callNext")}
          </Button>
        )
      }
    >
      {!queue ? (
        <Rows n={4} className="h-16" />
      ) : queue.total === 0 ? (
        <EmptyState icon="people" title={t("empty")} description={t("emptyText")} className="py-8" />
      ) : (
        <>
          <ul className="flex flex-col" data-tour="list">
            {queue.rows.map((s, i) => (
              <WaitingRow key={s.no} s={s} first={i === 0} now={src.now} onStart={onStart} />
            ))}
          </ul>
          <More shown={queue.rows.length} total={queue.total} busy={src.loadingMore === "waiting"} onMore={() => src.showMore("waiting")} />
        </>
      )}
    </PtCard>
  )
}

function WaitingRow({ s, first, now, onStart }: { s: ApiPhysioWaitingRow; first: boolean; now: number; onStart?: (s: ApiPhysioSession) => void }) {
  const t = useTranslations("physiotherapy.therapists")
  const ta = useTranslations("physiotherapy.area")
  const ts = useTranslations("physiotherapy.start")
  const name = useNames()
  const program = useProgramText()
  const since = s.arrived_at ?? s.start_at
  const wait = since ? minutesSince(since, now) : 0
  const long = first && wait >= LONG_WAIT
  const type = s.plan.care_type && CARE_TYPE[s.plan.care_type]
  // Both alerts mean a paused plan, and a session of a paused plan can't start.
  const paused = s.alert === "paused" || s.alert === "red_flag"
  return (
    <li className="flex flex-wrap items-center gap-3 border-b py-3.5 first:pt-0 last:border-b-0 last:pb-0 sm:flex-nowrap">
      <span className={cn("flex h-10 w-13 shrink-0 items-center justify-center rounded-md text-sm font-medium tabular-nums", long ? "bg-destructive-soft text-destructive" : "bg-muted text-foreground")}>
        <bdi dir="ltr">{s.ticket ?? DASH}</bdi>
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-foreground">
          {/* The name opens the plan of care, which is not on the API yet. */}
          <UnavailableTip>{name(s.patient)}</UnavailableTip>
          {type && type !== "clinic" && <TypeChip type={type} />}
        </span>
        <span className="text-xs text-muted-foreground">
          <bdi>{program(s)}</bdi>
        </span>
        {(s.area || s.pain !== null) && (
          <span className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
            {s.area && <DotLabel tone={AREA_TONE[s.area]}>{ta(s.area)}</DotLabel>}
            {s.pain !== null && <DotLabel tone="gray">{t("pain", { score: ltrRun(`${s.pain}/10`) })}</DotLabel>}
          </span>
        )}
      </div>
      <div className="flex w-20 shrink-0 flex-col text-xs">
        <span className="text-muted-foreground">{t("waitingFor")}</span>
        <span className={cn("text-sm tabular-nums", long ? "font-medium text-destructive" : "text-foreground")}>{t("min", { n: wait })}</span>
      </div>
      {onStart &&
        (paused ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="inline-flex cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 max-sm:w-full">
                <Button size="sm" variant={first ? "default" : "outline"} disabled className="max-sm:w-full">
                  {t("start")}
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{ts("paused")}</TooltipContent>
          </Tooltip>
        ) : (
          <Button size="sm" variant={first ? "default" : "outline"} onClick={() => onStart(s)} className="max-sm:w-full">
            {t("start")}
          </Button>
        ))}
    </li>
  )
}

/* ------------------------------------------------------------------ therapists today */

function Time({ at }: { at: string | null }) {
  return at ? <Latin>{riyadhTime(at)}</Latin> : DASH
}

function useBoardText() {
  const t = useTranslations("physiotherapy.therapists")
  return (rows: ApiPhysioTherapistRow[]) =>
    t("todayText", { n: rows.length, busy: rows.filter((r) => r.status === "in_session").length, leave: rows.filter((r) => r.status === "leave").length })
}

function Board({ rows }: { rows: ApiPhysioTherapistRow[] | null }) {
  const t = useTranslations("physiotherapy.therapists")
  const name = useNames()
  const textOf = useBoardText()
  const mayEdit = useHolds("doctors.edit")
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <PtCard title={t("today")} text={rows && textOf(rows)} action={mayEdit && isTabEnabled("doctors", "list") && <EditSchedule />}>
      {!rows ? (
        <Rows n={4} className="h-10" />
      ) : rows.length === 0 ? (
        <EmptyState icon="people" title={t("none")} className="py-8" />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[600px] border-collapse text-sm">
            <thead className="bg-muted">
              <tr>
                {(["therapist", "patient", "focus", "started", "ends", "status"] as const).map((k) => (
                  <th key={k} className={th}>
                    {t(`col.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className={cn(td, "text-xs font-medium text-foreground")}>{name(r)}</td>
                  <td className={cn(td, "text-foreground")}>{r.patient ? name(r.patient) : DASH}</td>
                  <td className={td}>{r.focus ? <DotLabel tone="amber">{name(r.focus)}</DotLabel> : DASH}</td>
                  <td className={cn(td, "tabular-nums")}>
                    <Time at={r.started_at} />
                  </td>
                  <td className={cn(td, "tabular-nums")}>
                    <Time at={r.ends_at} />
                  </td>
                  <td className={td}>{r.status ? <BoardBadge status={r.status} /> : DASH}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PtCard>
  )
}

/** Doctors owns the hours (D8): the button opens its staff list, where the menu of each therapist leads to the schedule. */
function EditSchedule() {
  const t = useTranslations("physiotherapy.therapists")
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/doctors">
        <Icon name="calendar-edit" size={20} />
        {t("schedule")}
      </Link>
    </Button>
  )
}

/* ------------------------------------------------------------------ needs attention */

function Attention({ src, attention, onRebook }: { src: TherapistsSource; attention: ApiPhysioTherapistBoard["attention"]; onRebook?: (s: ApiPhysioSession) => void }) {
  const t = useTranslations("physiotherapy.therapists")
  return (
    <PtCard title={t("attention")} text={t("attentionText", { n: attention.total })}>
      <ul className="flex flex-col gap-4">
        {attention.rows.map((x) => (
          <AttentionRow key={`${x.kind}-${x.session?.no ?? x.plan_no}`} x={x} now={src.now} onRebook={onRebook} />
        ))}
      </ul>
      <More shown={attention.rows.length} total={attention.total} busy={src.loadingMore === "attention"} onMore={() => src.showMore("attention")} />
    </PtCard>
  )
}

function AttentionRow({ x, now, onRebook }: { x: ApiPhysioAttentionLine; now: number; onRebook?: (s: ApiPhysioSession) => void }) {
  const t = useTranslations("physiotherapy.therapists")
  const tp = useTranslations("physiotherapy.plans")
  const name = useNames()
  const mayRebook = useHolds("physiotherapy.checkin")
  const { session } = x
  const text = {
    missed: () => t("missedAt", { time: ltrRun(x.at ? riyadhTime(x.at) : DASH) }),
    waiting: () => t("waitingLong", { n: x.at ? minutesSince(x.at, now) : 0 }),
    red_flag: () => tp("pausedFlag"),
    paused: () => tp("paused"),
  }[x.kind]()
  return (
    <li className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{name(x.patient)}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{text}</span>
      </div>
      <div className="flex flex-col items-end gap-1">
        {session && mayRebook && onRebook && (
          <button
            type="button"
            onClick={() => onRebook(session)}
            aria-label={t("rebookFor", { name: name(x.patient) })}
            className="inline-flex cursor-pointer rounded-sm outline-none hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <StatusBadge tone="warning">{t("rebook")}</StatusBadge>
          </button>
        )}
        {x.told_doctor_at && <StatusBadge tone="neutral">{t("doctorTold", { time: ltrRun(riyadhTime(x.told_doctor_at)) })}</StatusBadge>}
      </div>
    </li>
  )
}

/* ------------------------------------------------------------------ print */

/** The waiting room and the therapists on paper: they sit next to the page (hidden on screen), open the browser's print window once and go away. */
function PrintedLists({ board, now, onDone }: { board: ApiPhysioTherapistBoard; now: number; onDone: () => void }) {
  const t = useTranslations("physiotherapy.therapists")
  const tb = useTranslations("physiotherapy.board")
  const name = useNames()
  const program = useProgramText()
  const textOf = useBoardText()
  const dates = useDates()
  const day = board.date || riyadhToday()
  const doneRef = React.useRef(onDone)
  React.useEffect(() => {
    doneRef.current = onDone
  })
  React.useEffect(() => {
    const done = () => doneRef.current()
    window.addEventListener("afterprint", done)
    const id = window.setTimeout(() => window.print(), 0)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("afterprint", done)
    }
  }, [])
  const cell = "border-b px-1.5 py-1.5 text-start align-top"
  return createPortal(
    <div data-physio-list className="hidden bg-white text-xs text-black print:block">
      <h1 className="text-base font-semibold">{t("pageTitle")}</h1>
      <p className="pb-3">{`${dates.weekdayShort(day)} ${dates.dayMonth(day)} ${dates.year(day)}`}</p>
      <h2 className="text-sm font-semibold">{t("waiting")}</h2>
      <p className="pb-1">{t("waitingText", { n: board.waiting.total })}</p>
      <table className="mb-5 w-full border-collapse">
        <tbody>
          {board.waiting.rows.map((s) => {
            const since = s.arrived_at ?? s.start_at
            return (
              <tr key={s.no} className="break-inside-avoid">
                <td className={cell}>
                  <Latin>{s.ticket ?? DASH}</Latin>
                </td>
                <td className={cell}>{name(s.patient)}</td>
                <td className={cell}>
                  <bdi>{program(s)}</bdi>
                </td>
                <td className={cell}>{t("waitingLong", { n: since ? minutesSince(since, now) : 0 })}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <h2 className="text-sm font-semibold">{t("today")}</h2>
      <p className="pb-1">{textOf(board.therapists)}</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {(["therapist", "patient", "focus", "started", "ends", "status"] as const).map((k) => (
              <th key={k} className={cn(cell, "font-semibold")}>
                {t(`col.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {board.therapists.map((r) => (
            <tr key={r.id} className="break-inside-avoid">
              <td className={cell}>{name(r)}</td>
              <td className={cell}>{r.patient ? name(r.patient) : DASH}</td>
              <td className={cell}>{r.focus ? name(r.focus) : DASH}</td>
              <td className={cell}>
                <Time at={r.started_at} />
              </td>
              <td className={cell}>
                <Time at={r.ends_at} />
              </td>
              <td className={cell}>{r.status ? tb(r.status) : DASH}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body
  )
}
