"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { APPT_CHIPS, ApiError, callInAppointment, finishAppointment, undoAppointment, type ApiApptChip, type ApiApptKpis, type ApiApptListRow, type ApiApptPlace, type ApiApptStatus } from "@/lib/api"
import { can, scopeOf } from "@/lib/permissions"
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { STATUS_TONE } from "../calendar/agenda"
import type { ApptStatus } from "../data"
import { AppointmentsFrame } from "../frame"
import { useHomeSub } from "../home-text"
import { useCalOverlay } from "../calendar/overlays"
import { ExportListDialog } from "./export-dialog"
import { ListOverlayData } from "./overlay-data"
import { useTodayList } from "./use-today-list"

const PAGE = 10

/** Rows with a status change in flight (a second click on the same row does nothing). */
const inFlight = new Set<number>()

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
export function LiveAppointmentsList() {
  const t = useTranslations("appointments.list")
  const tv = useTranslations("appointments")
  const tc = useTranslations("common.availability")
  const dates = useDates()
  // `?status=noShow` opens the list on that chip (Reports drill-down); an unknown value means All.
  const asked = useSearchParams().get("status") as ApiApptChip | null
  const [chip, setChip] = React.useState<ApiApptChip>(asked && APPT_CHIPS.includes(asked) ? asked : "all")
  const [wanted, setPage] = React.useState(1)
  const [exporting, setExporting] = React.useState(false)
  const [place, setPlace] = React.useState<ApiApptPlace | null>(null)
  const data = useTodayList(chip, place, wanted)
  const page = data.page
  const meta = data.list?.meta
  const total = meta?.total ?? 0
  const counts = meta?.counts
  const pick = (c: ApiApptChip) => {
    setChip(c)
    setPage(1)
    data.forgetAll()
  }
  const rows = data.rows
  const compact = data.all ?? data.head?.slice(0, PAGE) ?? rows?.slice(0, PAGE) ?? []
  const day = meta?.date
  const weekday = day ? dates.weekdayLong(day) : ""
  const tabCounts = data.tabs ? { calendar: data.tabs.calendar, list: data.tabs.list, waiting: data.tabs.waiting } : undefined

  return (
    <ListOverlayData rows={rows} reload={data.reload}>
    <AppointmentsFrame api onExport={() => setExporting(true)} counts={tabCounts}>
      <ListKpis kpis={meta?.kpis} weekday={weekday} />
      {data.failed && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">{t("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
          </div>
          <Button variant="outline" onClick={data.reload}>
            <TryAgainLabel />
          </Button>
        </div>
      )}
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
          <Select
            value={place ?? "all"}
            onValueChange={(v) => {
              setPlace(v === "all" ? null : (v as ApiApptPlace))
              setPage(1)
              data.forgetAll()
            }}
          >
            <SelectTrigger size="sm" className="ms-auto h-8 w-auto min-w-40" aria-label={t("visitFilter.label")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">{t("visitFilter.all")}</SelectItem>
              <SelectItem value="clinic">{tv("new.service.inPerson")}</SelectItem>
              <SelectItem value="telehealth">{tv("new.service.telehealth")}</SelectItem>
              <SelectItem value="home">{tv("home.filter")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {data.failed ? null : rows === null ? (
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
                        <span title={tc("thirdParty")} className="inline-flex">
                          <Icon name="info-circle" size={14} aria-label={tc("thirdParty")} />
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

      {exporting && <ExportListDialog open={exporting} onOpenChange={setExporting} chip={chip} place={place} count={counts?.[chip] ?? 0} day={day ?? ""} />}
    </AppointmentsFrame>
    </ListOverlayData>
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

function useRowText(a: ApiApptListRow) {
  const t = useTranslations("appointments")
  const locale = useLocale()
  const ar = locale === "ar"
  const pick = (n: { name_en: string; name_ar: string } | null) => (n ? (ar ? n.name_ar : n.name_en) : "—")
  const home = useHomeSub()(a)
  return {
    home,
    name: pick(a.patient),
    doctor: pick(a.doctor),
    clinic: pick(a.clinic),
    reason: a.reason ? (ar ? a.reason.ar : a.reason.en) : "—",
    time: `${a.start}–${a.end}`,
    status: t(`status.${STATUS[a.status] ?? "booked"}`),
  }
}

function TableRow({ a, onChanged }: { a: ApiApptListRow; onChanged: () => void }) {
  const t = useTranslations("appointments.list")
  const tc = useTranslations("common.availability")
  const x = useRowText(a)
  const overlay = useCalOverlay()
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
      <td className="truncate px-2 font-medium">
        <button
          type="button"
          onClick={() => overlay.open("details", a)}
          className={cn("max-w-full cursor-pointer truncate rounded-sm text-start font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50", a.status === "cancelled" && "text-muted-foreground line-through")}
        >
          {x.name}
        </button>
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
        {a.reminder_sent_at ? (
          <span className="flex items-center gap-1.5 text-xs" title={tc("thirdParty")}>
            <Icon name="tick-circle" size={14} className="shrink-0 text-success" />
            {t("sent")}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground" title={tc("thirdParty")}>
            —
          </span>
        )}
      </td>
      <td className="px-2">
        <StatusBadge tone={STATUS_TONE[STATUS[a.status] ?? "booked"]}>{x.status}</StatusBadge>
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

function CompactRow({ a, onChanged }: { a: ApiApptListRow; onChanged: () => void }) {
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
              {x.home && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Icon name="house" size={14} className="shrink-0" aria-hidden />
                  {x.home}
                </span>
              )}
            </span>
            <StatusBadge tone={STATUS_TONE[STATUS[a.status] ?? "booked"]}>{x.status}</StatusBadge>
          </button>
        }
      />
    </li>
  )
}

/**
 * Row actions by status: check in (booked / confirmed) → call in (arrived) → finish (with doctor); send reminder,
 * reschedule, mark no-show and cancel while the visit hasn't started. Call in and Finish visit use the endpoints of the calendar
 * story (APT-01). View details, Check in, Reschedule, Mark no-show and Cancel open the calendar's dialogs, which run on the API; the list is read
 * again after each change. A home visit has its steps (On my way, Arrived, Complete) in View details. "Show in calendar" works. Send reminder stays switched off (D49). A view-only role gets View details and Show in calendar only.
 */
function RowMenu({ a, trigger, onChanged }: { a: ApiApptListRow; trigger: React.ReactElement; onChanged: () => void }) {
  const t = useTranslations("appointments.list")
  const ts = useTranslations("appointments.status")
  const tc = useTranslations("common.availability")
  const router = useRouter()
  const overlay = useCalOverlay()
  const x = useRowText(a)
  const editable = can("appointments", "edit")
  const open = a.status === "booked" || a.status === "confirmed"
  const home = a.home !== null
  // The steps of a home visit belong to its nurse or therapist, whose list holds their own visits only.
  const mine = scopeOf("appointments", "view") === "own"
  // Somebody at the door cannot be moved or cancelled.
  const early = open || (a.status === "arrived" && !home)
  const th = useTranslations("appointments.home")

  const vars = { name: x.name, doctor: x.doctor, time: a.start }

  // Call in and Finish visit change the status at once; the toast offers Undo, which puts the previous status back.
  const move = async (run: () => Promise<unknown>, title: string, description: string) => {
    // One change at a time per row: a second click while the first is in flight does nothing.
    if (inFlight.has(a.id)) return
    inFlight.add(a.id)
    const from = STATUS[a.status] ?? "booked"
    try {
      await run()
    } catch (e) {
      inFlight.delete(a.id)
      onChanged()
      if (e instanceof ApiError && e.status === 409) toast.warning(t("actionStale"))
      else if (e instanceof ApiError && e.reason === "physio_session") toast.warning(t("physioSession"))
      else toast.error(t("actionFailed"), { description: t("actionFailedText"), retry: () => void move(run, title, description) })
      return
    }
    inFlight.delete(a.id)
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
            () => {
              onChanged()
              toast.warning(t("undoFailed"), { description: t("undoFailedText") })
            }
          )
        },
      },
    })
  }

  const items: (ActionItem | false)[][] = [
    [
      { key: "details", icon: "document-text", label: t("menu.details"), onSelect: () => overlay.open("details", a) },
      editable && open && !home && { key: "checkIn", icon: "tick-circle", label: t("menu.checkIn"), onSelect: () => overlay.open("checkIn", a) },
      editable && a.status === "arrived" && !home && { key: "callIn", icon: "people", label: t("menu.callIn"), onSelect: () => void move(() => callInAppointment(a.id, a.version), t("toast.calledIn"), t("toast.calledInText", vars)) },
      editable && a.status === "with_doctor" && !home && { key: "finish", icon: "tick-square", label: t("menu.finish"), onSelect: () => void move(() => finishAppointment(a.id, a.version), t("toast.finished"), t("toast.finishedText", vars)) },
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
      editable && early && { key: "reschedule", icon: "calendar-add", label: t("menu.reschedule"), onSelect: () => overlay.open("reschedule", a) },
    ],
    [
      editable && (home ? mine && a.home?.status === "on_the_way" : early) && {
        key: "noShow",
        icon: "close-circle",
        label: home ? th("details.notHome") : t("menu.noShow"),
        destructive: true,
        onSelect: () => overlay.open(home ? "notHome" : "noShow", a),
      },
      editable && early && { key: "cancel", icon: "trash", label: t("menu.cancel"), destructive: true, onSelect: () => overlay.open("cancel", a) },
    ],
  ]
  return <ActionMenu title={x.name} description={`${x.time} · ${x.doctor}`} align="end" width="w-56" trigger={trigger} groups={items.filter((g) => g.some(Boolean))} />
}
