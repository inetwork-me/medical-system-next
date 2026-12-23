"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { OTHER_PLANS, PT_TODAY, TODAY_TRENDS, minsBetween, timeOf } from "./data"
import { CheckInDialog } from "./dialogs/check-in"
import { MarkMissedDialog } from "./dialogs/mark-missed"
import { StartSessionDialog } from "./dialogs/start-session"
import { PhysioFrame } from "./frame"
import { NEW_PLAN_HREF, planHref } from "./href"
import { dayCounts, endsThisWeek, inFilter, nextFreeSlot, overdue, planStatus, reportDue, type DayFilter } from "./machine"
import { Latin, PatientWho, ProgramChips, SessionBadge, TypeChip } from "./parts"
import { ptCan } from "./roles"
import { usePlans, useSessions } from "./store"
import { usePtText } from "./text"
import type { PlanOfCare, Session } from "./types"

const PAGE_WIDE = 8
const PAGE_COMPACT = 6
const FILTERS: DayFilter[] = ["all", "checkedIn", "notes", "missed", "done"]
const FILTERS_COMPACT: DayFilter[] = ["all", "checkedIn", "notes"]

/** Plan counts for the KPIs: ending this week and needing a report (seeded plans + the others). */
export function usePlanCounts() {
  const plans = usePlans()
  const live = plans.filter((p) => !["completed", "discharged"].includes(planStatus(p)))
  return {
    active: live.length + OTHER_PLANS.active,
    ending: live.filter(endsThisWeek).length + OTHER_PLANS.endingThisWeek,
    needReport: live.filter(reportDue).length + OTHER_PLANS.needReport,
  }
}

/**
 * Physiotherapy · Today (module home): 4 KPIs (Sessions today, Checked in, Notes to write, Plans ending this week),
 * then "Today's sessions": search, status filter, the sessions table (wide) or cards (compact), "Showing n of N" and
 * Show more. Row actions follow the status: Open, Write note, Start session, Rebook, View.
 */
export function Today() {
  const t = useTranslations("physiotherapy.today")
  const { b, ar, staffName } = usePtText()
  const tr = useTranslations("physiotherapy")
  const dates = useDates()
  const sessions = useSessions()
  const plans = usePlans()
  const c = dayCounts(sessions)
  const pc = usePlanCounts()
  const planOf = (id: string) => plans.find((p) => p.id === id)
  const waiting = sessions.filter((s) => s.status === "checked_in" && s.checkedInAt).map((s) => minsBetween(s.checkedInAt!))
  const postOp = sessions.filter((s) => s.status === "checked_in" && planOf(s.planId)?.type === "post_op").length
  const line = useLine()

  const exportList = () => {
    const file = `physiotherapy-today-${stamp()}.xlsx`
    const head = (["plan", "patient", "program", "therapist", "type", "status"] as const).map((k) => t(`col.${k}`))
    const body = sessions.map((s) => {
      const p = planOf(s.planId)
      return [s.planId, p ? `${b(p.patient.name)} · ${p.patient.mrn}` : "", p ? p.program.map(b).join(", ") : "", staffName(s.therapistId), p ? tr(`type.${p.type}`) : "", `${tr(`status.${s.status}`)} · ${line(s)}`]
    })
    saveBlob(xlsxBlob(head, body, { sheet: t("title"), rtl: ar }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }

  return (
    <PhysioFrame
      actions={
        <>
          {ptCan("export") && (
            <Button variant="outline" onClick={exportList} data-flow="py-export">
              <Icon name="export" size={24} />
              {t("export")}
            </Button>
          )}
          {ptCan("create") && (
            <Button asChild data-flow="py-new-plan">
              <Link href={NEW_PLAN_HREF}>
                <Icon name="add" size={24} />
                {t("newPlan")}
              </Link>
            </Button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" data-tour="kpis">
        <StatCard
          icon="activity"
          tile="accent"
          label={<Short full={t("kpi.sessions")} short={t("kpi.sessionsShort")} />}
          value={c.all}
          delta={`+${TODAY_TRENDS.vsLastWeekPct}%`}
          caption={t("kpi.vsLast", { day: dates.weekdayShort(PT_TODAY) })}
          className="max-md:p-4"
        />
        <StatCard
          icon="activity"
          tile="warning"
          label={<Short full={t("kpi.checkedIn")} short={t("kpi.checkedInShort")} />}
          value={c.checkedIn}
          delta={postOp ? t("kpi.postOp", { n: postOp }) : undefined}
          caption={waiting.length ? t("kpi.longest", { n: Math.max(...waiting) }) : undefined}
          className="max-md:p-4"
        />
        <StatCard
          icon="timer-1"
          tile="info"
          label={<Short full={t("kpi.notes")} short={t("kpi.notesShort")} />}
          value={c.notes}
          delta={c.notesLate ? t("kpi.late", { n: c.notesLate }) : undefined}
          deltaTone={c.notesLate ? "warning" : "success"}
          caption={c.notesLate ? t("kpi.fromYesterday") : undefined}
          className="max-md:p-4"
        />
        <StatCard
          icon="danger"
          tile="destructive"
          label={<Short full={t("kpi.ending")} short={t("kpi.endingShort")} />}
          value={pc.ending}
          delta={pc.needReport ? t("kpi.needReport", { n: pc.needReport }) : undefined}
          deltaTone={pc.needReport ? "destructive" : "success"}
          caption={pc.needReport ? t("kpi.reportDue") : undefined}
          className="max-md:p-4"
        />
      </div>
      <TodaysSessions />
    </PhysioFrame>
  )
}

/** Full label on desktop, the short one on tablet and mobile ("Sessions" / "Notes"). */
function Short({ full, short }: { full: string; short: string }) {
  return (
    <>
      <span className="hidden xl:inline">{full}</span>
      <span className="xl:hidden">{short}</span>
    </>
  )
}

/** The status line under the badge: "Room 2 · since 09:05", "Ended 09:40", "Waiting 9 min", "Booked 10:20", "Starts 11:20", "Note signed 09:40". */
export function useLine() {
  const t = useTranslations("physiotherapy.today.line")
  const { b } = usePtText()
  return (s: Session) => {
    switch (s.status) {
      case "in_session":
        return s.room ? t("inRoom", { room: b(s.room), time: timeOf(s.startedAt ?? s.start) }) : t("since", { time: timeOf(s.startedAt ?? s.start) })
      case "note_to_write":
        return s.start.slice(0, 10) < PT_TODAY ? t("endedYesterday", { time: timeOf(s.endedAt ?? s.start) }) : t("ended", { time: timeOf(s.endedAt ?? s.start) })
      case "checked_in":
        return t("waiting", { n: minsBetween(s.checkedInAt ?? s.start) })
      case "missed":
        return t("booked", { time: timeOf(s.start) })
      case "upcoming":
        return overdue(s) ? t("late", { time: timeOf(s.start) }) : t("starts", { time: timeOf(s.start) })
      case "done":
        return s.note?.signedAt ? t("signed", { time: timeOf(s.note.signedAt) }) : t("doneAt", { time: timeOf(s.endedAt ?? s.start) })
      default:
        return t("stopped", { time: timeOf(s.endedAt ?? s.start) })
    }
  }
}

/** A plan that needs attention shows a red row (a red flag pause or a progress report due). */
export const alertOf = (p: PlanOfCare | undefined) => !!p && (p.pausedReason === "red_flag" || reportDue(p))

type RowOn = { start: (id: string) => void; missed: (id: string) => void; /** The session started last (the guide points at its Open). */ latest?: string }

/** Widget / Physio Sessions ("Today's sessions"). Wide from a 896px container (desktop), compact below. */
function TodaysSessions() {
  const t = useTranslations("physiotherapy.today")
  const dates = useDates()
  const sessions = useSessions()
  const plans = usePlans()
  const [query, setQuery] = React.useState("")
  const [filter, setFilter] = React.useState<DayFilter>("all")
  const [shown, setShown] = React.useState({ wide: PAGE_WIDE, compact: PAGE_COMPACT })
  const [starting, setStarting] = React.useState<string | null>(null)
  const [missing, setMissing] = React.useState<string | null>(null)
  const [checkIn, setCheckIn] = React.useState(false)
  const c = dayCounts(sessions)
  const planOf = (id: string) => plans.find((p) => p.id === id)
  const q = query.trim().toLowerCase()
  const matches = (s: Session) => {
    const p = planOf(s.planId)
    return !q || [s.planId, p?.patient.mrn ?? "", p?.patient.name.en ?? ""].some((v) => v.toLowerCase().includes(q)) || (p?.patient.name.ar ?? "").includes(query.trim())
  }
  const rows = sessions.filter((s) => matches(s) && inFilter(s, filter))
  const totalOf: Record<DayFilter, number> = { all: c.all, checkedIn: c.checkedIn, notes: c.notes, missed: c.missed, done: c.done }
  const total = q ? rows.length : totalOf[filter]
  const print = () => toast.success(t("printed"), { description: t("printedText", { n: total }) })
  const latest = sessions.filter((s) => s.status === "in_session").sort((a, z) => (z.startedAt ?? "").localeCompare(a.startedAt ?? ""))[0]?.id
  const on: RowOn = { start: setStarting, missed: setMissing, latest }

  return (
    <section aria-labelledby="pt-today" data-tour="list" className="@container/wl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/wl:p-5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id="pt-today" className="text-lg font-semibold text-foreground">
            {t("title")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("subtitle", { date: `${dates.weekdayShort(PT_TODAY)} ${dates.dayMonth(PT_TODAY)} ${dates.year(PT_TODAY)}` })}</p>
        </div>
        {ptCan("checkIn") && (
          <Button variant="outline" size="sm" onClick={() => setCheckIn(true)} data-flow="py-checkin">
            <Icon name="scan-barcode" size={20} />
            <span className="max-sm:sr-only">{t("checkIn")}</span>
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={print}>
          <Icon name="printer" size={20} />
          <span className="max-sm:sr-only">{t("print")}</span>
        </Button>
      </header>

      <div className="flex flex-col gap-2 @4xl/wl:flex-row @4xl/wl:items-center">
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          aria-label={t("search")}
          startIcon={<Icon name="search-normal-1" size={16} />}
          className="@4xl/wl:w-75"
          data-tour="search"
        />
        <Segmented
          size="sm"
          value={filter}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="hidden @4xl/wl:ms-auto @4xl/wl:flex *:h-6"
          options={FILTERS.map((f) => ({ value: f, label: t(`filter.${f}`, { n: totalOf[f] }) }))}
        />
        <Segmented
          size="sm"
          value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
          onValueChange={setFilter}
          aria-label={t("filter.label")}
          className="*:h-6 @4xl/wl:hidden"
          options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${f}`, { n: totalOf[f] }) }))}
        />
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon="activity"
          title={t("empty")}
          description={t("emptyText")}
          className="py-12"
          actions={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("clear")}
            </Button>
          }
        />
      ) : (
        <>
          <SessionsTable rows={rows.slice(0, shown.wide)} on={on} />
          <SessionCards rows={rows.slice(0, shown.compact)} on={on} />
          <footer className="hidden items-center gap-3 @4xl/wl:flex">
            <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: Math.min(shown.wide, rows.length), total })}</span>
            {rows.length > shown.wide && (
              <Button variant="outline" size="sm" onClick={() => setShown((s) => ({ ...s, wide: s.wide + PAGE_WIDE }))}>
                {t("showMore")}
              </Button>
            )}
          </footer>
          {rows.length > shown.compact && (
            <Button variant="outline" className="w-full @4xl/wl:hidden" onClick={() => setShown((s) => ({ ...s, compact: s.compact + PAGE_COMPACT }))}>
              {t("showMoreMobile", { n: rows.length - shown.compact })}
            </Button>
          )}
        </>
      )}
      {starting && <StartSessionDialog sessionId={starting} onOpenChange={(o) => !o && setStarting(null)} />}
      {missing && <MarkMissedDialog sessionId={missing} onOpenChange={(o) => !o && setMissing(null)} />}
      {checkIn && <CheckInDialog onOpenChange={(o) => !o && setCheckIn(false)} onStart={setStarting} />}
    </section>
  )
}

/** Rebook a missed session on the next free slot (an SMS goes out while Messages is on). */
export function useRebook() {
  const t = useTranslations("physiotherapy.today")
  const { b } = usePtText()
  const dates = useDates()
  return (p: PlanOfCare) => {
    const at = nextFreeSlot()
    toast.success(t("rebooked", { name: b(p.patient.name) }), { description: t("rebookedText", { day: `${dates.weekdayShort(at)} ${timeOf(at)}` }) })
  }
}

/** The row's action, by status and the user's permissions. */
function RowAction({ s, p, on, block }: { s: Session; p?: PlanOfCare; on: RowOn; block?: boolean }) {
  const t = useTranslations("physiotherapy.today.action")
  const rebook = useRebook()
  const w = block ? "w-full" : undefined
  if (!p) return null
  if (s.status === "in_session")
    return (
      <Button size="sm" asChild className={w} data-flow={s.id === on.latest ? "py-open-started" : undefined}>
        <Link href={planHref(p.id, "notes")}>{t("open")}</Link>
      </Button>
    )
  if (s.status === "note_to_write")
    return ptCan("write") ? (
      <Button size="sm" variant="outline" asChild className={w} data-flow="py-write-note">
        <Link href={planHref(p.id, "notes")}>{t("write")}</Link>
      </Button>
    ) : null
  if (s.status === "checked_in")
    return ptCan("session") ? (
      <Button size="sm" onClick={() => on.start(s.id)} className={w} data-flow="py-start">
        {t("start")}
      </Button>
    ) : null
  if (s.status === "missed")
    return ptCan("checkIn") ? (
      <Button size="sm" variant="outline" onClick={() => rebook(p)} className={w} data-flow="py-rebook">
        {t("rebook")}
      </Button>
    ) : null
  if (s.status === "upcoming" && overdue(s) && ptCan("checkIn"))
    return (
      <Button size="sm" variant="outline" onClick={() => on.missed(s.id)} className={w} data-flow="py-mark-missed">
        {t("missed")}
      </Button>
    )
  return (
    <Button size="sm" variant="outline" asChild className={w}>
      <Link href={planHref(p.id, s.status === "done" ? "notes" : "assessment")}>{t(s.status === "done" ? "view" : "open")}</Link>
    </Button>
  )
}

function AlertMark({ size }: { size: 16 | 18 }) {
  const t = useTranslations("physiotherapy.today")
  return <Icon name="danger" size={size} className="shrink-0 text-destructive" label={t("alert")} />
}

function SessionsTable({ rows, on }: { rows: Session[]; on: RowOn }) {
  const t = useTranslations("physiotherapy.today")
  const { age, ar, staffName } = usePtText()
  const plans = usePlans()
  const line = useLine()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="hidden overflow-hidden rounded-lg border @4xl/wl:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <colgroup>
          <col className="w-[112px]" />
          <col />
          <col className="w-[230px]" />
          <col className="w-[140px]" />
          <col className="w-[86px]" />
          <col className="w-[140px]" />
          <col className="w-[132px]" />
        </colgroup>
        <thead className="bg-muted">
          <tr>
            <th className={th}>{t("col.plan")}</th>
            <th className={th}>{t("col.patient")}</th>
            <th className={th}>{t("col.program")}</th>
            <th className={th}>{t("col.therapist")}</th>
            <th className={th}>{t("col.type")}</th>
            <th className={th}>{t("col.status")}</th>
            <th className={th}>
              <span className="sr-only">{t("col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const p = plans.find((x) => x.id === s.planId)
            if (!p) return null
            const alert = alertOf(p) && s.status !== "done"
            const sub = ar ? (
              <>
                {age(p.patient)} · <Latin>{p.patient.mrn}</Latin>
              </>
            ) : (
              `${p.patient.mrn} · ${age(p.patient)}`
            )
            return (
              <tr key={s.id} className={cn("border-t", alert && "bg-destructive-soft")}>
                <td className={td}>
                  <Link href={planHref(p.id)} dir="ltr" className="inline-flex items-center gap-1.5 rounded-sm text-xs text-foreground tabular-nums outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {alert && <AlertMark size={16} />}
                    {p.id}
                  </Link>
                </td>
                <td className={td}>
                  <PatientWho p={p.patient} sub={sub} />
                </td>
                <td className={td}>
                  <ProgramChips items={p.program} />
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{staffName(s.therapistId)}</td>
                <td className={td}>
                  <TypeChip type={p.type} />
                </td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-0.5">
                    <SessionBadge status={s.status} />
                    <span className="text-xs text-muted-foreground tabular-nums">{line(s)}</span>
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction s={s} p={p} on={on} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function SessionCards({ rows, on }: { rows: Session[]; on: RowOn }) {
  const t = useTranslations("physiotherapy.today")
  const { ar } = usePtText()
  const plans = usePlans()
  const line = useLine()
  return (
    <ul className="flex flex-col @4xl/wl:hidden">
      {rows.map((s) => {
        const p = plans.find((x) => x.id === s.planId)
        if (!p) return null
        const alert = alertOf(p) && s.status !== "done"
        const sub = ar ? (
          <>
            <Latin>{p.patient.mrn}</Latin> · <Latin>{p.id}</Latin>
          </>
        ) : (
          `${p.id} · ${p.patient.mrn}`
        )
        return (
          <li key={s.id} className="flex flex-col gap-2 border-b py-3 last:border-b-0">
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <PatientWho p={p.patient} sub={sub} />
              </div>
              {alert && <AlertMark size={18} />}
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href={planHref(p.id)} aria-label={t("openPlan", { no: p.id })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            </div>
            <ProgramChips items={p.program} n={3} />
            <div className="flex flex-wrap items-center gap-1.5">
              <SessionBadge status={s.status} />
              <TypeChip type={p.type} />
              <span className="text-xs text-muted-foreground tabular-nums">{line(s)}</span>
            </div>
            {/* v17.1: phones also get Rebook (missed) and Mark missed (late), like the table rows. */}
            {(["checked_in", "note_to_write", "in_session", "missed"].includes(s.status) || (s.status === "upcoming" && overdue(s))) && <RowAction s={s} p={p} on={on} block />}
          </li>
        )
      })}
    </ul>
  )
}
