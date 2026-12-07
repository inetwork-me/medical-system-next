"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { APPT_CHIPS, ApiError, callInAppointment, finishAppointment, undoAppointment, type ApiApptChip, type ApiApptKpis, type ApiApptRow, type ApiApptStatus } from "@/lib/api"
import { can } from "@/lib/permissions"
import { useRouter } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { ActionMenu, type ActionItem } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { FilterChip, Pagination } from "@/components/ds/module-controls"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState, SkeletonCard, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { STATUS_TONE } from "../calendar/agenda"
import type { ApptStatus } from "../data"
import type { LiveAppointment } from "../store"
import { AppointmentsFrame } from "../frame"
import { ExportListDialog } from "./export-dialog"
import { useTodayList } from "./use-today-list"

const PAGE = 10

/** The API sends snake_case statuses; the screen's keys are camelCase. */
const STATUS: Record<ApiApptStatus, ApptStatus> = {
  booked: "booked",
  confirmed: "confirmed",
  arrived: "arrived",
  with_doctor: "withDoctor",
  completed: "completed",
  no_show: "noShow",
  cancelled: "cancelled",
}

/**
 * Appointments · List (1440 / 768 / 390): KPIs (md+) + "Today's appointments" card with status chips, on the API. The server
 * pages the rows (10 a page) and sends the chip counts and the four KPI numbers with them. Wide card: table (Time · Patient ·
 * Doctor & clinic · Type · Reminder · Status · ⋯). Narrow (tablet, mobile): compact rows; tapping a row opens its actions
 * (bottom sheet on mobile); "Show all" reads the rest.
 */
export function AppointmentsList() {
  const t = useTranslations("appointments.list")
  const dates = useDates()
  const locale = useLocale()
  // `?status=noShow` opens the list on that chip (Reports drill-down); an unknown value means All.
  const asked = useSearchParams().get("status") as ApiApptChip | null
  const [chip, setChip] = React.useState<ApiApptChip>(asked && APPT_CHIPS.includes(asked) ? asked : "all")
  const [page, setPage] = React.useState(1)
  const [exporting, setExporting] = React.useState(false)
  const data = useTodayList(chip, page)
  const meta = data.list?.meta
  const total = meta?.total ?? 0
  const counts = meta?.counts
  const pick = (c: ApiApptChip) => {
    setChip(c)
    setPage(1)
  }
  const rows = data.rows
  const compact = data.all ?? rows?.slice(0, PAGE) ?? []
  const day = meta?.date
  const weekday = day ? new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", { weekday: "long", timeZone: "Asia/Riyadh", numberingSystem: "latn" }).format(new Date(`${day}T12:00:00Z`)) : ""
  const tabCounts = meta ? { calendar: meta.kpis.today, list: meta.kpis.today, waiting: meta.kpis.waiting } : undefined

  return (
    <AppointmentsFrame onExport={() => setExporting(true)} counts={tabCounts}>
      <ListKpis kpis={meta?.kpis} weekday={weekday} />
      <section className="@container/list flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">
              {day ? t("subtitle", { date: `${dates.weekdayShort(day)} ${dates.short(day)}`, count: counts?.all ?? 0 }) : " "}
            </p>
          </div>
          <ActionMenu
            title={t("title")}
            align="end"
            trigger={
              <Button variant="ghost" size="icon-sm" aria-label={t("more")}>
                <Icon name="more" size={16} />
              </Button>
            }
            groups={[
              [
                can("appointments", "export") && { key: "export", icon: "export", label: t("exportToday"), onSelect: () => setExporting(true) },
                { key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() },
              ],
            ]}
          />
        </header>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("col.status")}>
          {APPT_CHIPS.map((c) => (
            <FilterChip key={c} selected={chip === c} count={counts?.[c]} onClick={() => pick(c)}>
              {t(`chips.${c}`)}
            </FilterChip>
          ))}
        </div>

        {data.failed ? (
          <EmptyState
            icon="warning-2"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-12"
            actions={
              <Button variant="outline" onClick={data.reload}>
                <TryAgainLabel />
              </Button>
            }
          />
        ) : rows === null ? (
          <div className="overflow-hidden rounded-lg border" aria-busy="true">
            {Array.from({ length: PAGE }, (_, i) => (
              <SkeletonRow key={i} className="border-b last:border-0" />
            ))}
          </div>
        ) : total === 0 ? (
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
                    <th scope="col" className="w-31.5 px-2 text-start font-medium">
                      <span className="inline-flex items-center gap-1">
                        {t("col.reminder")}
                        <span title={t("reminderNotConnected")} className="inline-flex">
                          <Icon name="info-circle" size={14} aria-label={t("reminderNotConnected")} />
                        </span>
                      </span>
                    </th>
                    <th scope="col" className="w-34 px-2 text-start font-medium">{t("col.status")}</th>
                    <th scope="col" className="w-14 pe-4">
                      <span className="sr-only">{t("col.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <TableRow key={a.id} a={a} onChanged={data.reload} />
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              className="hidden @min-[60rem]/list:flex"
              page={page}
              pageCount={Math.max(1, meta?.last_page ?? 1)}
              onPage={setPage}
              info={t("showing", { from: (page - 1) * PAGE + 1, to: Math.min(page * PAGE, total), total })}
            />

            {/* Narrow: compact rows */}
            <ul className="flex flex-col @min-[60rem]/list:hidden">
              {compact.map((a) => (
                <CompactRow key={a.id} a={a} onChanged={data.reload} />
              ))}
            </ul>
            {compact.length < total && (
              <Button variant="outline" className="h-10 @min-[60rem]/list:hidden" onClick={data.showAll} loading={data.loadingAll}>
                {t("showAll")}
              </Button>
            )}
          </>
        )}
      </section>

      {exporting && <ExportListDialog open={exporting} onOpenChange={setExporting} chip={chip} count={counts?.[chip] ?? 0} day={day ?? ""} />}
    </AppointmentsFrame>
  )
}

function TryAgainLabel() {
  const t = useTranslations("common.actions")
  return <>{t("tryAgain")}</>
}

/**
 * KPI row (design · Stat Card ×4): today · waiting now (average wait) · completed (% of today) · no-show (% this week). Every
 * figure and change comes from the server (D10, D24); a change the server cannot work out yet shows a dash.
 */
export function ListKpis({ kpis, weekday, className }: { kpis?: ApiApptKpis; weekday: string; className?: string }) {
  const t = useTranslations("appointments.list.kpi")
  if (!kpis) {
    return (
      <div className={cn("hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4", className)} aria-busy="true">
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    )
  }
  const sign = kpis.today_delta > 0 ? "+" : ""
  return (
    <div className={cn("hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4", className)}>
      <StatCard
        icon="calendar-tick"
        label={t("today")}
        value={kpis.today}
        delta={`${sign}${kpis.today_delta}`}
        deltaTone={kpis.today_delta < 0 ? "destructive" : "success"}
        caption={t("vsLastWeekday", { weekday })}
      />
      <StatCard
        icon="clock"
        tile="warning"
        label={t("waiting")}
        value={kpis.waiting}
        delta={kpis.average_wait_minutes === null ? "—" : t("minutes", { n: kpis.average_wait_minutes })}
        deltaTone="warning"
        caption={t("avgWait")}
      />
      <StatCard icon="tick-circle" tile="success" label={t("completed")} value={kpis.completed} delta={`${kpis.completed_percent}%`} caption={t("ofToday")} />
      <StatCard
        icon="close-circle"
        tile="destructive"
        label={t("noShow")}
        value={kpis.no_show}
        delta={kpis.no_show_week_percent === null ? "—" : `${kpis.no_show_week_percent}%`}
        deltaTone="destructive"
        caption={t("thisWeek")}
      />
    </div>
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

function useRowText(a: ApiApptRow) {
  const t = useTranslations("appointments")
  const locale = useLocale()
  const ar = locale === "ar"
  const pick = (n: { name_en: string; name_ar: string } | null) => (n ? (ar ? n.name_ar : n.name_en) : "—")
  return {
    name: pick(a.patient),
    doctor: pick(a.doctor),
    clinic: pick(a.clinic),
    reason: a.reason ? (ar ? a.reason.ar : a.reason.en) : "—",
    time: `${a.start}–${a.end}`,
    status: t(`status.${STATUS[a.status]}`),
  }
}

function TableRow({ a, onChanged }: { a: ApiApptRow; onChanged: () => void }) {
  const t = useTranslations("appointments.list")
  const x = useRowText(a)
  return (
    <tr className="h-14 border-b last:border-b-0">
      <td className="ps-4">
        <span className="flex flex-col">
          <bdi dir="ltr" className="w-fit font-medium tabular-nums">
            {x.time}
          </bdi>
          <span className="text-xs text-muted-foreground">{t("duration", { n: a.minutes })}</span>
        </span>
      </td>
      <td className={cn("truncate px-2 font-medium", a.status === "cancelled" && "text-muted-foreground line-through")}>{x.name}</td>
      <td className="px-2">
        <span className="flex flex-col">
          <span className="truncate">{x.doctor}</span>
          <span className="truncate text-xs text-muted-foreground">{x.clinic}</span>
        </span>
      </td>
      <td className="px-2">
        <span className="flex items-center gap-1.5">
          <Icon name={a.telehealth ? "video" : "hospital"} size={14} className="shrink-0 text-muted-foreground" aria-label={a.telehealth ? t("video") : t("inClinic")} />
          <span className="truncate">{x.reason}</span>
        </span>
      </td>
      <td className="px-2">
        {a.reminder_sent_at ? (
          <span className="flex items-center gap-1.5 text-xs">
            <Icon name="tick-circle" size={14} className="shrink-0 text-success" />
            {t("sent")}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground" title={t("reminderNotConnected")}>
            —
          </span>
        )}
      </td>
      <td className="px-2">
        <StatusBadge tone={STATUS_TONE[STATUS[a.status]]}>{x.status}</StatusBadge>
      </td>
      <td className="pe-4 text-end">
        <RowMenu
          a={a}
          onChanged={onChanged}
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={t("menu.label", { name: x.name })}>
              <Icon name="more" size={16} />
            </Button>
          }
        />
      </td>
    </tr>
  )
}

function CompactRow({ a, onChanged }: { a: ApiApptRow; onChanged: () => void }) {
  const t = useTranslations("appointments")
  const x = useRowText(a)
  return (
    <li className="border-b last:border-b-0">
      <RowMenu
        a={a}
        onChanged={onChanged}
        trigger={
          <button
            type="button"
            aria-label={t("list.menu.label", { name: x.name })}
            className="flex w-full cursor-pointer items-start gap-3 py-3 text-start outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <span className="flex w-12 shrink-0 flex-col">
              <span className="text-sm font-medium tabular-nums">{a.start}</span>
              <span className="text-xs text-muted-foreground">{t("calendar.minutes", { n: a.minutes })}</span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={cn("text-sm font-medium", a.status === "cancelled" && "text-muted-foreground line-through")}>{x.name}</span>
              <span className="text-xs text-muted-foreground">
                {x.doctor} · {x.reason}
              </span>
            </span>
            <StatusBadge tone={STATUS_TONE[STATUS[a.status]]}>{x.status}</StatusBadge>
          </button>
        }
      />
    </li>
  )
}

/**
 * Row actions by status: check in (booked / confirmed) → call in (arrived) → finish (with doctor); send reminder,
 * reschedule, mark no-show and cancel while the visit hasn't started. Call in and Finish visit use the endpoints of the calendar
 * story (APT-01). The items that open a dialog or the details sheet (those are the calendar story's screens, still on sample
 * data) stay visible, switched off and labelled (D49). "Show in calendar" works. A view-only role gets View details and Show in calendar only.
 */
function RowMenu({ a, trigger, onChanged }: { a: ApiApptRow; trigger: React.ReactElement; onChanged: () => void }) {
  const t = useTranslations("appointments.list")
  const ts = useTranslations("appointments.status")
  const tc = useTranslations("common.availability")
  const router = useRouter()
  const x = useRowText(a)
  const editable = can("appointments", "edit")
  const open = a.status === "booked" || a.status === "confirmed"
  const early = open || a.status === "arrived"

  const vars = { name: x.name, doctor: x.doctor, time: a.start }

  // Call in and Finish visit change the status at once; the toast offers Undo, which puts the previous status back.
  const move = async (run: () => Promise<unknown>, title: string, description: string) => {
    const from = STATUS[a.status]
    try {
      await run()
    } catch (e) {
      toast.error(t("actionFailed"), {
        description: e instanceof ApiError && e.status === 409 ? t("actionStale") : t("actionFailedText"),
        retry: () => void move(run, title, description),
      })
      onChanged()
      return
    }
    onChanged()
    toast.success(title, {
      description,
      action: {
        label: t("toast.undo"),
        onClick: () => {
          undoAppointment(a.id).then(
            () => {
              onChanged()
              toast.info(t("toast.undone"), { description: t("toast.undoneText", { name: x.name, status: ts(from) }) })
            },
            () => toast.error(t("actionFailed"), { description: t("actionFailedText"), retry: onChanged })
          )
        },
      },
    })
  }

  const off = (key: string, icon: ActionItem["icon"], label: string, destructive = false): ActionItem => ({
    key,
    icon,
    label: (
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-xs font-normal text-muted-foreground">{tc("notAvailable")}</span>
      </span>
    ),
    disabled: true,
    destructive,
  })

  const items: (ActionItem | false)[][] = [
    [
      off("details", "document-text", t("menu.details")),
      editable && open && off("checkIn", "tick-circle", t("menu.checkIn")),
      editable && a.status === "arrived" && { key: "callIn", icon: "people", label: t("menu.callIn"), onSelect: () => void move(() => callInAppointment(a.id, a.version), t("toast.calledIn"), t("toast.calledInText", vars)) },
      editable && a.status === "with_doctor" && { key: "finish", icon: "tick-square", label: t("menu.finish"), onSelect: () => void move(() => finishAppointment(a.id, a.version), t("toast.finished"), t("toast.finishedText", vars)) },
      { key: "day", icon: "calendar-2", label: t("menu.openDay"), onSelect: () => router.push("/appointments") },
    ],
    [
      editable && open && {
        key: "remind",
        icon: "sms",
        label: (
          <span className="flex flex-col">
            <span>{t("menu.remind")}</span>
            <span className="text-xs font-normal text-muted-foreground">{tc("thirdParty")}</span>
          </span>
        ),
        disabled: true,
      },
      editable && early && off("reschedule", "calendar-add", t("menu.reschedule")),
    ],
    [editable && early && off("noShow", "close-circle", t("menu.noShow"), true), editable && early && off("cancel", "trash", t("menu.cancel"), true)],
  ]
  return <ActionMenu title={x.name} description={`${x.time} · ${x.doctor}`} align="end" width="w-56" trigger={trigger} groups={items.filter((g) => g.some(Boolean))} />
}
