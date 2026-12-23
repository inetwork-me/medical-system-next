"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { bi } from "@/lib/mock/bi"
import { useRouter } from "@/i18n/navigation"
import { isNabdiEnabled } from "@/lib/integrations/nabdi"
import { useDates } from "@/i18n/dates"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { STATUS_TONE } from "../calendar/agenda"
import { ExportDialog } from "../calendar/export"
import { DOCTORS, doctorById, hhmm, TODAY, type ApptStatus } from "../data"
import { AppointmentsFrame } from "../frame"
import { useHomeLine } from "../home-ui"
import { useApptOverlay } from "../overlays"
import { useAppointmentActions, useAppointmentsOn, type LiveAppointment } from "../store"

type Chip = "all" | "waiting" | "withDoctor" | "completed" | "noShow" | "cancelled"
const CHIPS: Chip[] = ["all", "waiting", "withDoctor", "completed", "noShow", "cancelled"]
const match = (c: Chip, s: ApptStatus) => c === "all" || (c === "waiting" ? s === "arrived" : s === c)
const PAGE = 10
/** Visit type filter (v13.0 adds Home visit). */
type VisitFilter = "all" | "inPerson" | "telehealth" | "home"
const visitOf = (a: { telehealth?: boolean; home?: unknown }): VisitFilter => (a.home ? "home" : a.telehealth ? "telehealth" : "inPerson")

/**
 * Appointments · List (1440 / 768 / 390): KPIs (md+) + "Today's appointments" card with status chips.
 * Wide card: table (Time · Patient · Doctor & clinic · Type · Reminder · Status · ⋯). Narrow (tablet, mobile):
 * compact rows; tapping a row opens its actions (bottom sheet on mobile).
 */
export function AppointmentsList() {
  const t = useTranslations("appointments.list")
  const dates = useDates()
  const list = useAppointmentsOn()(TODAY)
  // `?status=noShow` opens the list on that chip (Reports drill-down: No-shows by clinic › Open).
  const asked = useSearchParams().get("status") as Chip | null
  const [chip, setChip] = React.useState<Chip>(asked && CHIPS.includes(asked) ? asked : "all")
  const [page, setPage] = React.useState(1)
  const [all, setAll] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  const [visit, setVisit] = React.useState<VisitFilter>("all")
  const tv = useTranslations("appointments")

  const rows = list.filter((a) => match(chip, a.status) && (visit === "all" || visitOf(a) === visit))
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE))
  const current = Math.min(page, pageCount)
  const paged = rows.slice((current - 1) * PAGE, current * PAGE)
  const compact = all ? rows : rows.slice(0, PAGE)
  const pick = (c: Chip) => {
    setChip(c)
    setPage(1)
    setAll(false)
  }

  return (
    <AppointmentsFrame onExport={() => setExporting(true)}>
      <Kpis list={list} />
      <section className="@container/list flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">{t("subtitle", { date: `${dates.weekdayShort(TODAY)} ${dates.short(TODAY)}`, count: list.length })}</p>
          </div>
          <ActionMenu
            title={t("title")}
            align="end"
            trigger={
              <Button data-flow="ap-l-more" variant="ghost" size="icon-sm" aria-label={t("more")}>
                <Icon name="more" size={16} />
              </Button>
            }
            groups={[
              [
                { key: "export", icon: "export", label: t("exportToday"), flow: "ap-l-export", onSelect: () => setExporting(true) },
                { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() },
              ],
            ]}
          />
        </header>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("col.status")}>
          {CHIPS.map((c) => (
            <FilterChip key={c} data-flow={`ap-l-chip-${c}`} selected={chip === c} count={list.filter((a) => match(c, a.status)).length} onClick={() => pick(c)}>
              {t(`chips.${c}`)}
            </FilterChip>
          ))}
          <Select
            value={visit}
            onValueChange={(v) => {
              setVisit(v as VisitFilter)
              setPage(1)
              setAll(false)
            }}
          >
            <SelectTrigger data-flow="ap-l-visit" size="sm" className="ms-auto h-8 w-auto min-w-40" aria-label={t("visitFilter.label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">{t("visitFilter.all")}</SelectItem>
              <SelectItem value="inPerson">{tv("new.service.inPerson")}</SelectItem>
              <SelectItem value="telehealth">{tv("new.service.telehealth")}</SelectItem>
              <SelectItem value="home">{tv("home.filter")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {rows.length === 0 ? (
          <EmptyState icon="calendar-2" title={t("empty")} description={t("emptyText")} className="py-12" />
        ) : (
          <>
            {/* Wide: table */}
            <div className="hidden overflow-hidden rounded-lg border @min-[60rem]/list:block">
              <table className="w-full table-fixed text-sm">
                <thead className="bg-muted text-xs text-muted-foreground">
                  <tr className="h-10 border-b text-start">
                    <th scope="col" className="w-[8.875rem] ps-4 text-start font-medium">{t("col.time")}</th>
                    <th scope="col" className="px-2 text-start font-medium">{t("col.patient")}</th>
                    <th scope="col" className="w-56.5 px-2 text-start font-medium">{t("col.doctor")}</th>
                    <th scope="col" className="w-39 px-2 text-start font-medium">{t("col.type")}</th>
                    <th scope="col" className="w-31.5 px-2 text-start font-medium">{t("col.reminder")}</th>
                    <th scope="col" className="w-34 px-2 text-start font-medium">{t("col.status")}</th>
                    <th scope="col" className="w-14 pe-4">
                      <span className="sr-only">{t("col.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((a) => (
                    <TableRow key={a.id} a={a} />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              className="hidden @min-[60rem]/list:flex"
              page={current}
              pageCount={pageCount}
              onPage={setPage}
              info={t("showing", { from: (current - 1) * PAGE + 1, to: Math.min(current * PAGE, rows.length), total: rows.length })}
            />

            {/* Narrow: compact rows */}
            <ul className="flex flex-col @min-[60rem]/list:hidden">
              {compact.map((a) => (
                <CompactRow key={a.id} a={a} />
              ))}
            </ul>
            {compact.length < rows.length && (
              <Button variant="outline" className="h-10 @min-[60rem]/list:hidden" onClick={() => setAll(true)}>
                {t("showAll")}
              </Button>
            )}
          </>
        )}
      </section>

      {exporting && <ExportDialog open={exporting} onOpenChange={setExporting} days={[TODAY]} doctors={DOCTORS.map((d) => d.id)} rangeLabel={dates.full(TODAY)} fileStem={`list-${TODAY}`} />}
    </AppointmentsFrame>
  )
}

/** KPI row (design · Stat Card ×4): today · waiting now (12 min average wait) · completed (% of today) · no-show. */
export function Kpis({ list, className }: { list: LiveAppointment[]; className?: string }) {
  const t = useTranslations("appointments.list.kpi")
  const completed = list.filter((a) => a.status === "completed").length
  return (
    <div className={cn("hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4", className)}>
      <StatCard icon="calendar-tick" label={t("today")} value={list.length} delta="+4" caption={t("vsLastMonday")} />
      <StatCard
        icon="clock"
        tile="warning"
        label={t("waiting")}
        value={list.filter((a) => a.status === "arrived").length}
        delta={t("minutes", { n: 12 })}
        deltaTone="warning"
        caption={t("avgWait")}
      />
      <StatCard
        icon="tick-circle"
        tile="success"
        label={t("completed")}
        value={completed}
        delta={`${Math.round((completed / Math.max(list.length, 1)) * 100)}%`}
        caption={t("ofToday")}
      />
      <StatCard
        icon="close-circle"
        tile="destructive"
        label={t("noShow")}
        value={list.filter((a) => a.status === "noShow").length}
        delta="3%"
        deltaTone="destructive"
        caption={t("thisWeek")}
      />
    </div>
  )
}

/** Guided-flow hooks on a row's menu trigger (the ⋯ button and the compact row): a clinic visit still to come, a no-show. */
const rowFlow = (a: LiveAppointment) =>
  a.home ? undefined : a.status === "booked" || a.status === "confirmed" ? "ap-l-row-open" : a.status === "noShow" ? "ap-l-row-noShow" : undefined

function useRowText(a: LiveAppointment) {
  const t = useTranslations("appointments")
  const locale = useLocale()
  const doc = doctorById(a.doctor)
  const home = useHomeLine()(a)
  return {
    home,
    name: a.patient ? bi(a.patient, locale) : t("calendar.bookedSlot"),
    doctor: bi(doc.name, locale),
    clinic: bi(doc.clinic, locale),
    reason: a.reason ? bi(a.reason, locale) : "—",
    time: `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`,
    status: t(`status.${a.status}`),
  }
}

function TableRow({ a }: { a: LiveAppointment }) {
  const t = useTranslations("appointments.list")
  const overlay = useApptOverlay()
  const x = useRowText(a)
  return (
    <tr className="h-14 border-b last:border-b-0">
      <td className="ps-4">
        <span className="flex flex-col">
          <bdi dir="ltr" className="w-fit font-medium tabular-nums">
            {x.time}
          </bdi>
          <span className="text-xs text-muted-foreground">{t("duration", { n: a.duration })}</span>
        </span>
      </td>
      <td className="truncate px-2 font-medium">
        <span className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => overlay.open("details", a)}
            className={cn("cursor-pointer truncate text-start hover:underline", a.status === "cancelled" && "text-muted-foreground line-through")}
          >
            {x.name}
          </button>
          {a.bookedVia === "nabdi" && isNabdiEnabled() && (
            <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-rose-200 bg-rose-50 px-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300">
              {t("nabdiBadge")}
            </span>
          )}
        </span>
      </td>
      <td className="px-2">
        <span className="flex flex-col">
          <span className="truncate">{x.doctor}</span>
          <span className="truncate text-xs text-muted-foreground">{x.clinic}</span>
        </span>
      </td>
      <td className="px-2">
        <span className="flex items-center gap-1.5">
          <Icon
            name={a.home ? "house" : a.telehealth ? "video" : "hospital"}
            size={14}
            className="shrink-0 text-muted-foreground"
            aria-label={a.home ? x.home : a.telehealth ? t("video") : t("inClinic")}
          />
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{x.reason}</span>
            {x.home && <span className="truncate text-xs text-muted-foreground">{x.home}</span>}
          </span>
        </span>
      </td>
      <td className="px-2">
        <span className="flex items-center gap-1.5 text-xs">
          <Icon name="tick-circle" size={14} className="shrink-0 text-success" />
          {t("sent")}
        </span>
      </td>
      <td className="px-2">
        <StatusBadge tone={STATUS_TONE[a.status]}>{x.status}</StatusBadge>
      </td>
      <td className="pe-4 text-end">
        <RowMenu
          a={a}
          trigger={
            <Button data-flow={rowFlow(a)} variant="ghost" size="icon-sm" aria-label={t("menu.label", { name: x.name })}>
              <Icon name="more" size={16} />
            </Button>
          }
        />
      </td>
    </tr>
  )
}

function CompactRow({ a }: { a: LiveAppointment }) {
  const t = useTranslations("appointments")
  const x = useRowText(a)
  return (
    <li className="border-b last:border-b-0">
      <RowMenu
        a={a}
        trigger={
          <button
            type="button"
            data-flow={rowFlow(a)}
            aria-label={t("list.menu.label", { name: x.name })}
            className="flex w-full cursor-pointer items-start gap-3 py-3 text-start outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="flex w-12 shrink-0 flex-col">
              <span className="text-sm font-medium tabular-nums">{hhmm(a.start)}</span>
              <span className="text-xs text-muted-foreground">{t("calendar.minutes", { n: a.duration })}</span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={cn("text-sm font-medium", a.status === "cancelled" && "text-muted-foreground line-through")}>{x.name}</span>
              <span className="text-xs text-muted-foreground">
                {x.doctor} · {x.reason}
              </span>
              {x.home && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Icon name="house" size={14} className="shrink-0" aria-hidden />
                  {x.home}
                </span>
              )}
            </span>
            <StatusBadge tone={STATUS_TONE[a.status]}>{x.status}</StatusBadge>
          </button>
        }
      />
    </li>
  )
}

/**
 * Row actions by status: check in (booked / confirmed) → call in (arrived) → finish (with doctor); send reminder,
 * mark no-show and cancel while the visit hasn't started. Each change shows a DS toast with Undo.
 */
function RowMenu({ a, trigger }: { a: LiveAppointment; trigger: React.ReactElement }) {
  const t = useTranslations("appointments.list")
  const ts = useTranslations("appointments.status")
  const router = useRouter()
  const { setStatus } = useAppointmentActions()
  const overlay = useApptOverlay()
  const x = useRowText(a)
  const doc = doctorById(a.doctor)
  const vars = { name: x.name, doctor: x.doctor, time: hhmm(a.start), room: doc.room }

  const move = (to: ApptStatus, title: string, description: string, tone: "success" | "info" = "success") => {
    const from = a.status
    const since = a.since
    setStatus(a.id, to)
    toast[tone](title, {
      description,
      action: {
        label: t("toast.undo"),
        onClick: () => {
          setStatus(a.id, from, since)
          toast.info(t("toast.undone"), { description: t("toast.undoneText", { name: x.name, status: ts(from) }) })
        },
      },
    })
  }

  const open = a.status === "booked" || a.status === "confirmed"
  // Home visits (v13.0): check in / call in / finish happen in the details panel (On my way → Arrived → Complete).
  const home = !!a.home
  const th = useTranslations("appointments.home")
  const items: (ActionItem | false)[][] = [
    [
      { key: "details", flow: "ap-l-m-details", icon: "document-text", label: t("menu.details"), onSelect: () => overlay.open("details", a) },
      open && !home && { key: "checkIn", flow: "ap-l-m-checkIn", icon: "tick-circle", label: t("menu.checkIn"), onSelect: () => overlay.open("checkIn", a) },
      a.status === "arrived" && !home && { key: "callIn", flow: "ap-l-m-callIn", icon: "people", label: t("menu.callIn"), onSelect: () => move("withDoctor", t("toast.calledIn"), t("toast.calledInText", vars)) },
      a.status === "withDoctor" && { key: "finish", flow: "ap-l-m-finish", icon: "tick-square", label: t("menu.finish"), onSelect: () => move("completed", t("toast.finished"), t("toast.finishedText", vars)) },
      { key: "day", flow: "ap-l-m-day", icon: "calendar-2", label: t("menu.openDay"), onSelect: () => router.push(a.date === TODAY ? "/appointments" : `/appointments?date=${a.date}`) },
    ],
    [
      open && {
        key: "remind",
        flow: "ap-l-m-remind",
        icon: "sms",
        label: t("menu.remind"),
        onSelect: () => overlay.open("sms", a),
      },
      (open || a.status === "arrived") && { key: "reschedule", flow: "ap-l-m-reschedule", icon: "calendar-add", label: t("menu.reschedule"), onSelect: () => overlay.open("reschedule", a) },
    ],
    [
      (open || a.status === "arrived") && {
        key: "noShow",
        flow: "ap-l-m-noShow",
        icon: "close-circle",
        label: home ? th("details.notHome") : t("menu.noShow"),
        destructive: true,
        onSelect: () => overlay.open(home ? "notHome" : "noShow", a),
      },
      (open || a.status === "arrived") && {
        key: "cancel",
        flow: "ap-l-m-cancel",
        icon: "trash",
        label: t("menu.cancel"),
        destructive: true,
        onSelect: () => overlay.open("cancel", a),
      },
    ],
  ]
  return <ActionMenu title={x.name} description={`${x.time} · ${x.doctor}`} align="end" width="w-56" trigger={trigger} groups={items.filter((g) => g.some(Boolean))} />
}
