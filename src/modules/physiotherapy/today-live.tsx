"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { can } from "@/lib/permissions"
import { saveBlob } from "@/lib/export/files"
import { exportPhysioSessions, type ApiPhysioName, type ApiPhysioSession, type ApiPhysioSessionFilter } from "@/lib/api"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { minutesSince, riyadhTime, riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { patientHref } from "@/modules/patients/href"
import { CheckInLive } from "./dialogs/check-in-live"
import { EndSessionLive } from "./dialogs/end-session-live"
import { MissedLive } from "./dialogs/missed-live"
import { RebookLive } from "./dialogs/rebook-live"
import { StartSessionLive } from "./dialogs/start-session-live"
import { PhysioFrame } from "./frame"
import { NEW_PLAN_HREF, planHref } from "./href"
import { Latin, PtChip, SessionBadge, TypeChip } from "./parts"
import { usePtText } from "./text"
import { allPhysioSessions, CARE_TYPE, usePhysioToday, type PhysioTodaySource } from "./today-source"

/** First page: 8 rows on desktop (table), 6 cards on tablet / mobile. The table shows from a 896px container (as the design). */
const PAGE_WIDE = 8
const PAGE_COMPACT = 6
const WIDE_FROM = 896
const FILTERS: ApiPhysioSessionFilter[] = ["all", "checked_in", "notes", "missed", "done"]
/** The compact filter keeps the three the design shows. */
const FILTERS_COMPACT: ApiPhysioSessionFilter[] = ["all", "checked_in", "notes"]
const FILTER_TEXT = { all: "all", checked_in: "checkedIn", notes: "notes", missed: "missed", done: "done" } as const
/** A booked patient is late, and can be marked missed, this many minutes after the time (the server checks it too). */
const LATE_AFTER = 10

/** The day of an instant on the clinic's clock. */
const riyadhDay = (at: string | number) => riyadhToday(typeof at === "number" ? at : Date.parse(at))

const isLate = (s: ApiPhysioSession, now: number) => s.status === "upcoming" && !!s.start_at && now - Date.parse(s.start_at) >= LATE_AFTER * 60_000

/** True from the container width the table needs; null until the first measure. */
function useWide(ref: React.RefObject<HTMLElement | null>) {
  const [wide, setWide] = React.useState<boolean | null>(null)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setWide(el.getBoundingClientRect().width >= WIDE_FROM)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return wide
}

type Step = "start" | "end" | "missed" | "rebook"
type RowOn = { step: (step: Step, s: ApiPhysioSession) => void; /** The session started last (the guide points at it). */ latest?: string }

/**
 * Physiotherapy · Today (module home) on the real API: 4 KPIs from one summary call, then "Today's sessions": search, status filter, the
 * sessions table (wide) or cards (compact), "Showing n of N" and Show more, all from the server. The row action follows the status and what
 * the user may do: Start session, End session, Mark missed, Rebook; Open, Write note and View wait for the plan pages. The page asks again
 * every 20 seconds while it is visible.
 */
export function TodayLive() {
  const t = useTranslations("physiotherapy.today")
  const locale = useLocale()
  const dates = useDates()
  const canCreate = useHolds("physiotherapy.plans.create")
  const exportAll = useHolds("physiotherapy.export")
  const exportOwn = useHolds("physiotherapy.export.own")
  const canCheckIn = useHolds("physiotherapy.checkin")
  const [filter, setFilter] = React.useState<ApiPhysioSessionFilter>("all")
  const [query, setQuery] = React.useState("")
  const [open, setOpen] = React.useState<{ step: Step; session: ApiPhysioSession } | null>(null)
  const [checkIn, setCheckIn] = React.useState(false)
  const [printing, setPrinting] = React.useState<ApiPhysioSession[] | null>(null)
  const [preparing, setPreparing] = React.useState(false)
  const sectionRef = React.useRef<HTMLElement | null>(null)
  const wide = useWide(sectionRef)
  const src = usePhysioToday(filter, query, wide === null ? null : wide ? PAGE_WIDE : PAGE_COMPACT)
  const s = src.summary
  const day = s?.date ?? riyadhToday()
  const subtitle = t("subtitle", { date: `${dates.weekdayShort(day)} ${dates.dayMonth(day)} ${dates.year(day)}` })
  const latest = src.rows.filter((r) => r.status === "in_session").sort((a, z) => (z.started_at ?? "").localeCompare(a.started_at ?? ""))[0]?.no
  const on = React.useMemo<RowOn>(() => ({ step: (step, session) => setOpen({ step, session }), latest }), [latest])
  const dialog = open && { session: open.session, onOpenChange: (o: boolean) => !o && setOpen(null), onDone: src.applySession, onChanged: src.refresh }

  const exportList = async () => {
    try {
      const blob = await exportPhysioSessions({ status: filter, search: query, locale: locale === "ar" ? "ar" : "en" })
      const file = `physiotherapy-today-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: t("exportedText", { file }) })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportList() })
    }
  }

  const print = async () => {
    setPreparing(true)
    try {
      setPrinting(await allPhysioSessions(filter, query))
    } catch {
      toast.error(t("printFailed"), { retry: () => void print() })
    } finally {
      setPreparing(false)
    }
  }

  return (
    <PhysioFrame
      counts={s?.tabs}
      actions={
        <>
          {(exportAll || exportOwn) && (
            <Button variant="outline" onClick={() => void exportList()}>
              <Icon name="export" size={24} />
              {t("export")}
            </Button>
          )}
          {canCreate && (
            <Button asChild>
              <Link href={NEW_PLAN_HREF}>
                <Icon name="add" size={24} />
                {t("newPlan")}
              </Link>
            </Button>
          )}
        </>
      }
    >
      {src.summaryFailed && !s && (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <Icon name="danger" size={18} />
          {t("summaryFailed")}
          <Button variant="outline" size="sm" onClick={src.reload}>
            {t("retry")}
          </Button>
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4" data-tour="kpis">
        {!s ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-37 w-full rounded-xl" />)
        ) : (
          <>
            <StatCard
              icon="activity"
              tile="accent"
              label={<Short full={t("kpi.sessions")} short={t("kpi.sessionsShort")} />}
              value={s.sessions}
              delta={s.change_pct === null ? undefined : <bdi dir="ltr">{`${s.change_pct > 0 ? "+" : ""}${s.change_pct}%`}</bdi>}
              deltaTone={s.change_pct !== null && s.change_pct < 0 ? "warning" : "success"}
              caption={s.change_pct === null ? undefined : t("kpi.vsLast", { day: dates.weekdayShort(day) })}
              className="max-md:p-4"
            />
            <StatCard
              icon="activity"
              tile="warning"
              label={<Short full={t("kpi.checkedIn")} short={t("kpi.checkedInShort")} />}
              value={s.counts.checked_in}
              delta={s.post_op ? t("kpi.postOp", { n: s.post_op }) : undefined}
              caption={s.longest_wait_min !== null ? t("kpi.longest", { n: s.longest_wait_min }) : undefined}
              className="max-md:p-4"
            />
            <StatCard
              icon="timer-1"
              tile="info"
              label={<Short full={t("kpi.notes")} short={t("kpi.notesShort")} />}
              value={s.counts.notes}
              delta={s.notes_late ? t("kpi.late", { n: s.notes_late }) : undefined}
              deltaTone={s.notes_late ? "warning" : "success"}
              caption={s.notes_late ? t("kpi.fromYesterday") : undefined}
              className="max-md:p-4"
            />
            <StatCard
              icon="danger"
              tile="destructive"
              label={<Short full={t("kpi.ending")} short={t("kpi.endingShort")} />}
              value={s.plans_ending}
              delta={s.reports_due ? t("kpi.needReport", { n: s.reports_due }) : undefined}
              deltaTone={s.reports_due ? "destructive" : "success"}
              caption={s.reports_due ? t("kpi.reportDue") : undefined}
              className="max-md:p-4"
            />
          </>
        )}
      </div>

      <section ref={sectionRef} aria-labelledby="pt-today" data-tour="list" className="@container/wl flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/wl:p-5">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id="pt-today" className="text-lg font-semibold text-foreground">
              {t("title")}
            </h2>
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {canCheckIn && (
            <Button variant="outline" size="sm" onClick={() => setCheckIn(true)}>
              <Icon name="scan-barcode" size={20} />
              <span className="max-sm:sr-only">{t("checkIn")}</span>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void print()} disabled={preparing || printing !== null}>
            <Icon name="printer" size={20} />
            <span className="max-sm:sr-only">{t("print")}</span>
          </Button>
        </header>

        <div className="flex flex-col gap-2 @4xl/wl:flex-row @4xl/wl:items-center">
          <Input
            type="search"
            value={query}
            maxLength={100}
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
            options={FILTERS.map((f) => ({ value: f, label: t(`filter.${FILTER_TEXT[f]}`, { n: s ? s.counts[f] : "–" }) }))}
          />
          <Segmented
            size="sm"
            value={FILTERS_COMPACT.includes(filter) ? filter : "all"}
            onValueChange={setFilter}
            aria-label={t("filter.label")}
            className="*:h-6 @4xl/wl:hidden"
            options={FILTERS_COMPACT.map((f) => ({ value: f, label: t(`filter.${FILTER_TEXT[f]}`, { n: s ? s.counts[f] : "–" }) }))}
          />
        </div>

        <Sessions src={src} wide={wide} on={on} filtered={filter !== "all" || query.trim() !== ""} onClear={() => (setQuery(""), setFilter("all"))} />
      </section>

      {dialog && open?.step === "start" && <StartSessionLive {...dialog} />}
      {dialog && open?.step === "end" && <EndSessionLive {...dialog} />}
      {dialog && open?.step === "missed" && <MissedLive {...dialog} />}
      {dialog && open?.step === "rebook" && <RebookLive {...dialog} />}
      {checkIn && <CheckInLive onOpenChange={(o) => !o && setCheckIn(false)} onChanged={src.refresh} />}
      {printing && <PrintedList rows={printing} title={t("title")} subtitle={subtitle} now={src.now} onDone={() => setPrinting(null)} />}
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

/* ------------------------------------------------------------------ rows */

function Sessions({ src, wide, on, filtered, onClear }: { src: PhysioTodaySource; wide: boolean | null; on: RowOn; filtered: boolean; onClear: () => void }) {
  const t = useTranslations("physiotherapy.today")
  const tcm = useTranslations("common")
  const rows = src.rows

  if (src.state === "loading" || wide === null) {
    return (
      <div className="flex flex-col gap-2" role="status" aria-label={t("loading")}>
        {Array.from({ length: wide === false ? PAGE_COMPACT : PAGE_WIDE }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }
  if (src.state === "error") {
    return (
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
    )
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon="activity"
        title={t("empty")}
        description={filtered ? t("emptyText") : undefined}
        className="py-12"
        actions={
          filtered ? (
            <Button variant="outline" onClick={onClear}>
              {t("clear")}
            </Button>
          ) : undefined
        }
      />
    )
  }

  return (
    <div className={cn("flex flex-col gap-4", src.busy && "opacity-60")} aria-busy={src.busy}>
      {wide ? <SessionsTable rows={rows} now={src.now} on={on} /> : <SessionCards rows={rows} now={src.now} on={on} />}
      {wide ? (
        <footer className="flex items-center gap-3">
          <span className="flex-1 text-xs text-muted-foreground">{t("showing", { shown: rows.length, total: src.total })}</span>
          {src.hasMore && (
            <Button variant="outline" size="sm" onClick={src.showMore} disabled={src.loadingMore}>
              {t("showMore")}
            </Button>
          )}
        </footer>
      ) : (
        src.hasMore && (
          <Button variant="outline" className="w-full" onClick={src.showMore} disabled={src.loadingMore}>
            {t("showMoreMobile", { n: src.total - rows.length })}
          </Button>
        )
      )}
    </div>
  )
}

/** The status line ("Room 2 · since 09:05", "Waiting 9 min"...): the server gives the instants, the screen counts from them. */
function useLineText() {
  const t = useTranslations("physiotherapy.today.line")
  const dates = useDates()
  return (s: ApiPhysioSession, now: number) => {
    const today = riyadhDay(now)
    /** The hour; a session of an earlier day also names the day. */
    const at = (iso: string) => (riyadhDay(iso) === today ? riyadhTime(iso) : `${dates.dayMonth(riyadhDay(iso))} ${riyadhTime(iso)}`)
    const start = s.start_at
    switch (s.status) {
      case "in_session": {
        const since = s.started_at ?? start
        if (!since) return ""
        return s.room ? t("inRoom", { room: s.room, time: at(since) }) : t("since", { time: at(since) })
      }
      case "note_to_write": {
        const end = s.ended_at ?? start
        if (!end) return ""
        const yesterday = riyadhDay(now - 86_400_000)
        return riyadhDay(end) === yesterday ? t("endedYesterday", { time: riyadhTime(end) }) : t("ended", { time: at(end) })
      }
      case "checked_in": {
        const wait = s.arrived_at ?? start
        return wait ? t("waiting", { n: minutesSince(wait, now) }) : ""
      }
      case "missed":
        return start ? t("booked", { time: at(start) }) : ""
      case "upcoming":
        return start ? t(isLate(s, now) ? "late" : "starts", { time: at(start) }) : ""
      case "done":
        return s.ended_at || start ? t("doneAt", { time: at((s.ended_at ?? start)!) }) : ""
      default:
        return s.ended_at || start ? t("stopped", { time: at((s.ended_at ?? start)!) }) : ""
    }
  }
}

function PatientCell({ s, sub }: { s: ApiPhysioSession; sub: React.ReactNode }) {
  const { ar } = usePtText()
  const linked = isModuleEnabled("patients") && can("patients")
  const name = <span className="truncate text-sm font-medium text-foreground">{ar ? s.patient.name_ar : s.patient.name_en}</span>
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{s.patient.initials}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        {linked ? (
          <Link href={patientHref(String(s.patient.id))} className="truncate rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {name}
          </Link>
        ) : (
          name
        )}
        <span className="truncate text-xs text-muted-foreground tabular-nums">{sub}</span>
      </div>
    </div>
  )
}

/** Program chips: the first `n` treatments, then "+rest". */
function Program({ items, n }: { items: ApiPhysioName[]; n: number }) {
  const { ar } = usePtText()
  const more = items.length - n
  return (
    <div className="flex flex-wrap items-center gap-1">
      {items.slice(0, n).map((x, i) => (
        <PtChip key={i} className="h-6">
          {ar ? x.name_ar : x.name_en}
        </PtChip>
      ))}
      {more > 0 && (
        <PtChip className="h-6">
          <Latin>{`+${more}`}</Latin>
        </PtChip>
      )}
    </div>
  )
}

/** The row's action, by status and permission. The notes page is not on the API yet, so Write note is off and says so. */
function RowAction({ s, now, on, block }: { s: ApiPhysioSession; now: number; on: RowOn; block?: boolean }) {
  const t = useTranslations("physiotherapy.today.action")
  const te = useTranslations("physiotherapy.end")
  const mayRun = useHolds("physiotherapy.sessions.run")
  const mayWrite = useHolds("physiotherapy.notes.write")
  const mayCheckIn = useHolds("physiotherapy.checkin")
  const w = block ? "w-full" : undefined

  if (s.status === "in_session" && mayRun)
    return (
      <Button size="sm" className={w} onClick={() => on.step("end", s)} data-flow={s.no === on.latest ? "pt-open-started" : undefined}>
        {te("action")}
      </Button>
    )
  if (s.status === "checked_in" && mayRun)
    return (
      <Button size="sm" className={w} onClick={() => on.step("start", s)} data-flow="pt-start">
        {t("start")}
      </Button>
    )
  // A patient who was checked in and left, or who is late.
  if (mayCheckIn && (s.status === "checked_in" || isLate(s, now)))
    return (
      <Button size="sm" variant="outline" className={w} onClick={() => on.step("missed", s)}>
        {t("missed")}
      </Button>
    )
  if (s.status === "missed" && mayCheckIn)
    return (
      <Button size="sm" variant="outline" className={w} onClick={() => on.step("rebook", s)}>
        {t("rebook")}
      </Button>
    )
  if (s.status !== "note_to_write" || !mayWrite)
    return (
      <Button size="sm" variant="outline" className={w} asChild>
        <Link href={planHref(s.plan.no)}>{t(s.status === "done" ? "view" : "open")}</Link>
      </Button>
    )
  return (
    <UnavailableTip className={block ? "flex w-full cursor-not-allowed rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" : undefined}>
      <Button size="sm" variant="outline" className={w} disabled>
        {t("write")}
      </Button>
    </UnavailableTip>
  )
}

function AlertMark({ size }: { size: 16 | 18 }) {
  const t = useTranslations("physiotherapy.today")
  return <Icon name="danger" size={size} className="shrink-0 text-destructive" label={t("alert")} />
}

function SessionsTable({ rows, now, on }: { rows: ApiPhysioSession[]; now: number; on: RowOn }) {
  const t = useTranslations("physiotherapy.today")
  const { age, ar } = usePtText()
  const lineOf = useLineText()
  const th = "h-10 px-1.5 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-1.5 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <div className="overflow-hidden rounded-lg border">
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
            const alert = s.alert !== null && s.status !== "done"
            const years = s.patient.age_months === null ? "" : age({ ageMonths: s.patient.age_months })
            const sub = ar ? (
              <>
                {years && `${years} · `}
                <Latin>{s.patient.mrn}</Latin>
              </>
            ) : (
              [s.patient.mrn, years].filter(Boolean).join(" · ")
            )
            return (
              <tr key={s.no} className={cn("border-t", alert && "bg-destructive-soft")}>
                <td className={td}>
                  <Link href={planHref(s.plan.no)} dir="ltr" className="inline-flex items-center gap-1.5 rounded-sm text-xs text-foreground tabular-nums outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    {alert && <AlertMark size={16} />}
                    {s.plan.no}
                  </Link>
                </td>
                <td className={td}>
                  <PatientCell s={s} sub={sub} />
                </td>
                <td className={td}>
                  <Program items={s.program} n={2} />
                </td>
                <td className={cn(td, "truncate text-muted-foreground")}>{s.therapist ? (ar ? s.therapist.name_ar : s.therapist.name_en) : ""}</td>
                <td className={td}>{s.plan.care_type && <TypeChip type={CARE_TYPE[s.plan.care_type]} />}</td>
                <td className={td}>
                  <div className="flex flex-col items-start gap-0.5">
                    <SessionBadge status={s.status} />
                    <span className="text-xs text-muted-foreground tabular-nums">{lineOf(s, now)}</span>
                  </div>
                </td>
                <td className={cn(td, "text-end")}>
                  <RowAction s={s} now={now} on={on} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function SessionCards({ rows, now, on }: { rows: ApiPhysioSession[]; now: number; on: RowOn }) {
  const t = useTranslations("physiotherapy.today")
  const { ar } = usePtText()
  const lineOf = useLineText()
  return (
    <ul className="flex flex-col">
      {rows.map((s) => {
        const alert = s.alert !== null && s.status !== "done"
        const sub = ar ? (
          <>
            <Latin>{s.patient.mrn}</Latin> · <Latin>{s.plan.no}</Latin>
          </>
        ) : (
          `${s.plan.no} · ${s.patient.mrn}`
        )
        return (
          <li key={s.no} className="flex flex-col gap-2 border-b py-3 last:border-b-0">
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <PatientCell s={s} sub={sub} />
              </div>
              {alert && <AlertMark size={18} />}
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href={planHref(s.plan.no)} aria-label={t("openPlan", { no: s.plan.no })}>
                  <Icon name="arrow-right-1" size={24} />
                </Link>
              </Button>
            </div>
            <Program items={s.program} n={3} />
            <div className="flex flex-wrap items-center gap-1.5">
              <SessionBadge status={s.status} />
              {s.plan.care_type && <TypeChip type={CARE_TYPE[s.plan.care_type]} />}
              <span className="text-xs text-muted-foreground tabular-nums">{lineOf(s, now)}</span>
            </div>
            <RowAction s={s} now={now} on={on} block />
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ print */

/** The filtered list on paper: it sits next to the page (hidden on screen), opens the browser's print window once and goes away. */
function PrintedList({ rows, title, subtitle, now, onDone }: { rows: ApiPhysioSession[]; title: string; subtitle: string; now: number; onDone: () => void }) {
  const t = useTranslations("physiotherapy.today")
  const tr = useTranslations("physiotherapy")
  const { ar } = usePtText()
  const lineOf = useLineText()
  const name = (n: ApiPhysioName | null) => (n ? (ar ? n.name_ar : n.name_en) : "")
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
      <h1 className="text-base font-semibold">{title}</h1>
      <p className="pb-3">{subtitle}</p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {(["plan", "patient", "program", "therapist", "type", "status"] as const).map((k) => (
              <th key={k} className={cn(cell, "font-semibold")}>
                {t(`col.${k}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.no} className="break-inside-avoid">
              <td className={cell}>
                <Latin>{s.plan.no}</Latin>
              </td>
              <td className={cell}>
                {name(s.patient)}
                <br />
                <Latin>{s.patient.mrn}</Latin>
              </td>
              <td className={cell}>{s.program.map(name).join(tr("listSep"))}</td>
              <td className={cell}>{name(s.therapist)}</td>
              <td className={cell}>{s.plan.care_type ? tr(`type.${CARE_TYPE[s.plan.care_type]}`) : ""}</td>
              <td className={cell}>{[tr(`status.${s.status}`), lineOf(s, now)].filter(Boolean).join(" · ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    document.body
  )
}
