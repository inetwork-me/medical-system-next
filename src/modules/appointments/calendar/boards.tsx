"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { bi } from "@/lib/mock/bi"
import { useDates } from "@/i18n/dates"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { Truncate } from "@/components/ds/truncate"
import { addDays, hhmm, type ApptStatus } from "../data"
import { useHomeSub } from "../home-text"
import { useCalendarContext, type CalAppt, type CalDoctor } from "./data"
import { useCalOverlay } from "./overlays"
import { CalendarError, CalendarLoading } from "./status"

/** 88px per hour (design · Day Board / Week Board). The board is 08:00 to 16:00 and grows only when an appointment falls outside. */
const HOUR = 88
type Grid = { start: number; end: number }
const px = (g: Grid, min: number) => ((min - g.start) * HOUR) / 60
const hoursOf = (g: Grid) =>
  Array.from({ length: (g.end - g.start) / 60 }, (_, i) => g.start + i * 60)
const heightOf = (g: Grid) => px(g, g.end)

/** Block look per status (design · Status legend). */
const LOOK: Record<
  ApptStatus | "break",
  { box: string; bar: string; sub: string; strike?: boolean }
> = {
  booked: {
    box: "border bg-card text-foreground",
    bar: "bg-border",
    sub: "text-muted-foreground",
  },
  confirmed: {
    box: "bg-accent text-accent-foreground",
    bar: "bg-primary",
    sub: "text-muted-foreground",
  },
  arrived: {
    box: "bg-warning-soft text-warning-soft-foreground",
    bar: "bg-warning",
    sub: "text-muted-foreground",
  },
  withDoctor: {
    box: "bg-primary text-primary-foreground",
    bar: "bg-primary",
    sub: "text-primary-foreground/80",
  },
  completed: {
    box: "bg-success-soft text-success-soft-foreground",
    bar: "bg-success",
    sub: "text-muted-foreground",
  },
  noShow: {
    box: "bg-destructive-soft text-destructive-soft-foreground",
    bar: "bg-destructive",
    sub: "text-muted-foreground",
  },
  cancelled: {
    box: "border bg-muted text-muted-foreground",
    bar: "bg-border",
    sub: "text-muted-foreground",
    strike: true,
  },
  break: {
    box: "border bg-muted text-muted-foreground opacity-80",
    bar: "bg-border",
    sub: "text-muted-foreground",
  },
}

/** One appointment (or lunch break) on a board column: 3px status bar + time / name / reason. */
function Block({
  grid,
  start,
  duration,
  name,
  reason,
  status,
  telehealth,
  home,
  label,
  onOpen,
}: {
  grid: Grid
  start: number
  duration: number
  name: string
  reason?: string
  status: ApptStatus | "break"
  telehealth?: boolean
  /** "Home visit · Al Malqa", in place of the reason. */
  home?: string
  label?: string
  onOpen?: () => void
}) {
  const t = useTranslations("appointments.calendar")
  const look = LOOK[status]
  const Tag = onOpen ? "button" : "div"
  const compact = duration < 30
  const top = px(grid, start) + 2
  const height = (duration * HOUR) / 60 - 4
  return (
    <Tag
      type={onOpen ? "button" : undefined}
      onClick={onOpen}
      role={label ? "listitem" : undefined}
      aria-label={label}
      data-flow={status === "booked" || status === "confirmed" ? "ap-booked" : undefined}
      className={cn(
        "absolute inset-x-1 flex overflow-hidden rounded-lg text-start text-xs leading-4",
        onOpen &&
          "cursor-pointer outline-none hover:brightness-[0.97] focus-visible:ring-[3px] focus-visible:ring-ring/50",
        look.box,
      )}
      style={{ top, height }}
    >
      <span aria-hidden className={cn("w-[3px] shrink-0", look.bar)} />
      {compact ? (
        <span className="flex min-w-0 flex-1 items-center gap-1.5 px-2">
          <span className="font-medium tabular-nums">{hhmm(start)}</span>
          <span className={cn("truncate", look.strike && "line-through")}>
            {name}
          </span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col gap-px px-2 pt-[5px]">
          <span className="flex items-center gap-1 tabular-nums">
            <bdi dir="ltr">
              {hhmm(start)}–{hhmm(start + duration)}
            </bdi>
            {telehealth && (
              <Icon name="video" size={12} aria-label={t("telehealth")} />
            )}
            {home && <Icon name="house" size={12} aria-label={home} />}
          </span>
          <span
            className={cn(
              "truncate font-medium",
              look.strike && "line-through",
            )}
          >
            {name}
          </span>
          {(home ?? reason) && duration >= 45 && (
            <span className={cn("truncate", look.sub)}>{home ?? reason}</span>
          )}
        </span>
      )}
    </Tag>
  )
}

function useApptText() {
  const locale = useLocale()
  const t = useTranslations("appointments")
  const { doctors } = useCalendarContext()
  const home = useHomeSub()
  return {
    home,
    name: (a: CalAppt) => bi(a.patient.name, locale),
    reason: (a: CalAppt) => (a.reason ? bi(a.reason, locale) : undefined),
    label: (a: CalAppt) => {
      const d = doctors.find((x) => x.id === a.doctor)
      return t("calendar.apptLabel", {
        time: `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`,
        patient: bi(a.patient.name, locale),
        doctor: d ? bi(d.name, locale) : "",
        status: t(`status.${a.status}`),
      })
    },
  }
}

/** Hour lines (full) + half-hour lines (50%), like the design grid. */
function Lines({ grid }: { grid: Grid }) {
  return (
    <>
      {hoursOf(grid).flatMap((h, i) => [
        <span
          key={`h${h}`}
          aria-hidden
          className="absolute inset-x-0 h-px bg-border"
          style={{ top: i * HOUR }}
        />,
        <span
          key={`m${h}`}
          aria-hidden
          className="absolute inset-x-0 h-px bg-border/50"
          style={{ top: i * HOUR + HOUR / 2 }}
        />,
      ])}
    </>
  )
}

/** Time gutter (56px) with the red "now" pill when the board shows today. */
function Times({ today, grid }: { today: boolean; grid: Grid }) {
  const t = useTranslations("appointments.calendar")
  const { clock } = useCalendarContext()
  return (
    <div className="relative" style={{ height: heightOf(grid) }}>
      {hoursOf(grid).map((h, i) => (
        <span
          key={h}
          className="absolute start-0 w-14 ps-3 text-xs text-muted-foreground tabular-nums"
          style={{ top: i * HOUR + 4 }}
        >
          {hhmm(h)}
        </span>
      ))}
      {today && (
        <span
          className="absolute start-1 z-10 rounded-full bg-destructive px-1.5 py-px text-xs font-medium text-primary-foreground tabular-nums"
          style={{ top: px(grid, clock.nowMin) - 9 }}
          aria-label={t("nowLine", { time: clock.nowLabel })}
        >
          {clock.nowLabel}
        </span>
      )}
    </div>
  )
}

function NowLine({ grid }: { grid: Grid }) {
  const { clock } = useCalendarContext()
  return (
    <span
      aria-hidden
      className="absolute inset-x-0 z-10 h-0.5 bg-destructive"
      style={{ top: px(grid, clock.nowMin) }}
    />
  )
}

/** Board shell: card, horizontal scroll when columns don't fit (tablet shows ~2 doctors at a time). */
function BoardShell({
  cols,
  colMin,
  head,
  body,
}: {
  cols: number
  colMin: string
  head: React.ReactNode
  body: React.ReactNode
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="overflow-x-auto [scrollbar-width:thin]">
        <div
          className="grid min-w-full"
          style={{
            gridTemplateColumns: `56px repeat(${cols}, minmax(${colMin}, 1fr))`,
          }}
        >
          {head}
          {body}
        </div>
      </div>
    </div>
  )
}

/* ================================================================== day */

/** Calendar · Day: one column per ticked doctor (avatar · name · clinic · count · colour swatch). */
export function DayBoard({ date }: { date: string }) {
  const t = useTranslations("appointments.calendar")
  const locale = useLocale()
  const text = useApptText()
  const { shown, rowsOn, rowsState, doctorsState, doctors, grid, clock } =
    useCalendarContext()
  const overlay = useCalOverlay()
  const today = date === clock.today
  if (doctorsState.error || rowsState.error)
    return (
      <CalendarError
        onRetry={() =>
          doctorsState.error ? doctorsState.reload() : rowsState.reload()
        }
      />
    )
  if (doctorsState.loading || rowsState.loading)
    return <CalendarLoading className="min-h-120" />
  if (!doctors.length) return <CalendarEmpty />
  const list = rowsOn(date)
  return (
    <BoardShell
      cols={shown.length}
      colMin="var(--day-col)"
      head={
        <>
          <div className="border-b" />
          {shown.map((d) => (
            <DoctorHead
              key={d.id}
              doctor={d}
              count={
                list.filter(
                  (a) => a.doctor === d.id && a.status !== "cancelled",
                ).length
              }
              home={homeDay(list, d.id)}
            />
          ))}
        </>
      }
      body={
        <>
          <Times today={today} grid={grid} />
          {shown.map((d) => (
            <div
              key={d.id}
              role="list"
              aria-label={bi(d.name, locale)}
              className="relative border-s"
              style={{ height: heightOf(grid) }}
            >
              <Lines grid={grid} />
              {d.breaks.map((b) => (
                <Block
                  key={`b${b.start}`}
                  grid={grid}
                  start={b.start}
                  duration={b.duration}
                  name={t("lunch")}
                  status="break"
                />
              ))}
              {list
                .filter((a) => a.doctor === d.id)
                .map((a) => (
                  <Block
                    key={a.id}
                    grid={grid}
                    start={a.start}
                    duration={a.duration}
                    name={text.name(a)}
                    reason={text.reason(a)}
                    status={a.status}
                    telehealth={a.telehealth}
                    home={text.home(a)}
                    label={text.label(a)}
                    onOpen={() => overlay.open("details", a)}
                  />
                ))}
              {today && <NowLine grid={grid} />}
            </div>
          ))}
        </>
      }
    />
  )
}

/** The branch has no doctor on the board for this date. */
function CalendarEmpty() {
  const t = useTranslations("appointments.calendar")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="people"
        title={t("noBoardDoctors")}
        description={t("noBoardDoctorsText")}
        className="py-16"
      />
    </div>
  )
}

/** The day of a nurse or therapist who only has home visits. */
const homeDay = (rows: CalAppt[], doctor: number) => {
  const mine = rows.filter(
    (a) => a.doctor === doctor && a.status !== "cancelled",
  )
  return mine.length > 0 && mine.every((a) => a.home !== null)
}

function DoctorHead({
  doctor,
  count,
  home,
}: {
  doctor: CalDoctor
  count: number
  home: boolean
}) {
  const t = useTranslations("appointments.calendar")
  const th = useTranslations("appointments.home")
  const locale = useLocale()
  return (
    <div className="flex items-center gap-2 border-b p-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
        {doctor.initials}
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-xs leading-4">
        <span className="truncate font-medium">
          {home
            ? th("dayView", { staff: bi(doctor.name, locale) })
            : bi(doctor.name, locale)}
        </span>
        <Truncate className="text-muted-foreground">
          {home
            ? th("dayCount", { n: count })
            : t("clinicAppts", { clinic: bi(doctor.clinic, locale), count })}
        </Truncate>
      </span>
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ background: doctor.color }}
      />
    </div>
  )
}

/* ================================================================== week */

/** Sunday → Thursday of the week of `date` (design · Week view). */
export const weekDays = (sunday: string) =>
  [0, 1, 2, 3, 4].map((i) => addDays(sunday, i))

/** Calendar · Week: one doctor, Sunday–Thursday; today's column tinted, "now" line across it. */
export function WeekBoard({ sunday }: { sunday: string }) {
  const dates = useDates()
  const text = useApptText()
  const { rowsOn, rowsState, doctorsState, doctors, shown, grid, clock } =
    useCalendarContext()
  const overlay = useCalOverlay()
  const days = weekDays(sunday)
  if (doctorsState.error || rowsState.error)
    return (
      <CalendarError
        onRetry={() =>
          doctorsState.error ? doctorsState.reload() : rowsState.reload()
        }
      />
    )
  if (doctorsState.loading || rowsState.loading)
    return <CalendarLoading className="min-h-120" />
  if (!doctors.length) return <CalendarEmpty />
  const doctor = shown[0]?.id
  return (
    <BoardShell
      cols={days.length}
      colMin="7.5rem"
      head={
        <>
          <div className="border-b" />
          {days.map((d) => {
            const today = d === clock.today
            return (
              <div
                key={d}
                className="flex flex-col items-center border-b p-2"
                aria-current={today ? "date" : undefined}
              >
                <span
                  className={cn(
                    "text-xs",
                    today ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {dates.weekdayShort(d)}
                </span>
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full text-sm font-medium tabular-nums",
                    today && "bg-primary text-primary-foreground",
                  )}
                >
                  {Number(d.slice(8, 10))}
                </span>
              </div>
            )
          })}
        </>
      }
      body={
        <>
          <Times today={days.includes(clock.today)} grid={grid} />
          {days.map((d) => (
            <div
              key={d}
              role="list"
              aria-label={dates.full(d)}
              className={cn(
                "relative border-s",
                d === clock.today && "bg-accent",
              )}
              style={{ height: heightOf(grid) }}
            >
              <Lines grid={grid} />
              {rowsOn(d)
                .filter((a) => a.doctor === doctor)
                .map((a) => (
                  <Block
                    key={a.id}
                    grid={grid}
                    start={a.start}
                    duration={a.duration}
                    name={text.name(a)}
                    status={a.status}
                    telehealth={a.telehealth}
                    home={text.home(a)}
                    label={text.label(a)}
                    onOpen={() => overlay.open("details", a)}
                  />
                ))}
              {d === clock.today && <NowLine grid={grid} />}
            </div>
          ))}
        </>
      }
    />
  )
}
