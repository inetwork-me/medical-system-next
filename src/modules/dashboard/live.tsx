"use client"

import * as React from "react"
import { useFormatter, useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  getDashboardToday,
  type ApiDashboardAppointment,
  type ApiDashboardAppointments,
  type ApiDashboardKpis,
  type ApiDashboardWidget,
} from "@/lib/api"
import { can } from "@/lib/permissions"
import { IfModule } from "@/lib/modules"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { StatCard } from "@/components/ds/stat-card"
import { EmptyState, SkeletonCard, SkeletonRow } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { Widget, WidgetMenu } from "@/components/ds/widget"
import { useAuthMode } from "@/components/shell/session"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { patientHref } from "@/modules/patients/href"

/* ---------------------------------------------------------------- data */

type Part<T> = { state: "loading" } | { state: "error" } | { state: "ok"; data: T | null }
type Parts = { kpis: Part<ApiDashboardKpis>; appointments: Part<ApiDashboardAppointments>; refreshing: ApiDashboardWidget[] }
type Ctx = Parts & { refresh: (w: ApiDashboardWidget) => void }

const LOADING: Parts = { kpis: { state: "loading" }, appointments: { state: "loading" }, refreshing: [] }
const DashCtx = React.createContext<Ctx | null>(null)

/** One request for the whole first view; a widget's Refresh asks for that widget only. Renders its children as they are in the sample build. */
export function DashboardData({ children }: { children: React.ReactNode }) {
  const live = useAuthMode() === "api"
  return live ? <LiveData>{children}</LiveData> : <>{children}</>
}

function LiveData({ children }: { children: React.ReactNode }) {
  const [parts, setParts] = React.useState<Parts>(LOADING)

  const load = React.useCallback((widgets: ApiDashboardWidget[] | undefined, signal?: AbortSignal) => {
    getDashboardToday(widgets, signal).then(
      (res) =>
        setParts((p) => ({
          kpis: !widgets || widgets.includes("kpis") ? { state: "ok", data: res.data.kpis ?? null } : p.kpis,
          appointments: !widgets || widgets.includes("appointments") ? { state: "ok", data: res.data.appointments ?? null } : p.appointments,
          refreshing: [],
        })),
      (e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        if (e instanceof ApiError && e.status === 401) return
        setParts((p) => ({
          kpis: !widgets || widgets.includes("kpis") ? { state: "error" } : p.kpis,
          appointments: !widgets || widgets.includes("appointments") ? { state: "error" } : p.appointments,
          refreshing: [],
        }))
      }
    )
  }, [])

  React.useEffect(() => {
    const ctl = new AbortController()
    load(undefined, ctl.signal)
    return () => ctl.abort()
  }, [load])

  const refresh = React.useCallback(
    (w: ApiDashboardWidget) => {
      setParts((p) => ({ ...p, [w]: { state: "loading" } }))
      load([w])
    },
    [load]
  )

  const value = React.useMemo(() => ({ ...parts, refresh }), [parts, refresh])
  return <DashCtx.Provider value={value}>{children}</DashCtx.Provider>
}

function useDash() {
  const c = React.useContext(DashCtx)
  if (!c) throw new Error("DashboardData is missing")
  return c
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("dashboard")
  const tc = useTranslations("common.actions")
  return (
    <div role="alert" className="flex min-h-32 flex-col items-center justify-center gap-3 text-center">
      <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {tc("tryAgain")}
      </Button>
    </div>
  )
}

/* ---------------------------------------------------------------- KPIs */

const signed = (v: number) => (v < 0 ? "−" : "+") + Math.abs(v)

/** The KPI row on the API: the cards the user may read; Critical patients waits for the Lab results module (D49). */
export function KpiRowLive() {
  const t = useTranslations("dashboard.kpi")
  const tc = useTranslations("common")
  const ta = useTranslations("common.availability")
  const format = useFormatter()
  const { kpis, refresh } = useDash()
  const n = (v: number) => format.number(v, "integer")
  const grid = "grid gap-4 sm:grid-cols-2 md:gap-6 xl:grid-cols-4"

  if (kpis.state === "loading")
    return (
      <div className={grid} aria-busy>
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
    )
  if (kpis.state === "error")
    return (
      <div className="rounded-xl border bg-card p-6">
        <LoadFailed onRetry={() => refresh("kpis")} />
      </div>
    )
  const k = kpis.data
  if (!k) return null
  const none = <span className="text-sm font-normal text-muted-foreground">{ta("notAvailable")}</span>
  const p = k.total_patients
  const a = k.appointments_today
  const w = k.average_wait

  return (
    <div className={grid}>
      {p && (
        <StatCard
          icon="profile-2user"
          label={t("totalPatients")}
          value={n(p.value)}
          delta={p.delta_pct === null ? undefined : `${p.delta_pct < 0 ? "−" : "+"}${format.number(Math.abs(p.delta_pct), { maximumFractionDigits: 1 })}%`}
          caption={p.delta_pct === null ? undefined : tc("stat.vsLastMonth")}
        />
      )}
      {a && <StatCard icon="calendar-tick" tile="info" label={t("appointmentsToday")} value={n(a.value)} delta={signed(a.delta)} deltaTone="info" caption={t("vsYesterday")} />}
      <StatCard icon="danger" tile="destructive" label={t("critical")} value={none} />
      {w && (
        <StatCard
          icon="clock"
          label={t("waitTime")}
          value={w.minutes === null ? "—" : t("minutes", { n: w.minutes })}
          delta={
            w.delta_minutes === null
              ? undefined
              : t.rich("minutesDelta", { sign: w.delta_minutes < 0 ? "−" : "+", n: Math.abs(w.delta_minutes), num: (c) => <bdi dir="ltr">{c}</bdi> })
          }
          deltaTone={w.delta_minutes !== null && w.delta_minutes > 0 ? "destructive" : "success"}
          caption={w.delta_minutes === null ? undefined : t("vsLastWeek")}
        />
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Today's appointments */

type Badge = "completed" | "inProgress" | "confirmed" | "pending" | "cancelled" | "noShow"
const BADGE: Record<ApiDashboardAppointment["status"], Badge> = {
  completed: "completed",
  with_doctor: "inProgress",
  confirmed: "confirmed",
  booked: "pending",
  arrived: "pending",
  cancelled: "cancelled",
  no_show: "noShow",
}
const TONE: Record<Badge, StatusTone> = { completed: "success", inProgress: "info", confirmed: "success", pending: "warning", cancelled: "destructive", noShow: "destructive" }

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => Array.from(s)[0])
    .join("")
    .toUpperCase()

function RowMenuLive({ patientId }: { patientId: number }) {
  const t = useTranslations("dashboard.appointments")
  const tw = useTranslations("common.widget")
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={tw("more")}>
          <Icon name="more" size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={patientHref(String(patientId))}>
            <Icon name="profile-circle" size={16} />
            {t("openPatient")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Today's appointments on the API: the first rows in time order; hidden for a user who may not view appointments (D2). */
export function AppointmentsWidgetLive({ className }: { className?: string }) {
  const t = useTranslations("dashboard.appointments")
  const ts = useTranslations("common.status")
  const locale = useLocale()
  const { appointments, refresh } = useDash()
  const ar = locale === "ar"
  const name = (o: { name_en: string; name_ar: string }) => (ar ? o.name_ar : o.name_en)
  const doctor = (d: ApiDashboardAppointment["doctor"]) => (d ? name(d) : "")
  const badge = (s: ApiDashboardAppointment["status"]) => (BADGE[s] === "noShow" ? t("noShow") : ts(BADGE[s]))

  if (appointments.state === "ok" && !appointments.data) return null
  const data = appointments.state === "ok" ? appointments.data : null
  const viewAll = (
    <IfModule id="appointments">
      <Button variant="ghost" size="sm" asChild className="hidden md:inline-flex">
        <Link href="/appointments">
          {t("viewAll")}
          <Icon name="arrow-right-1" size={16} />
        </Link>
      </Button>
    </IfModule>
  )

  return (
    <Widget
      className={className}
      title={t("title")}
      description={
        data ? (
          <>
            <span className="md:hidden">{t("descriptionShort", { count: data.scheduled, left: data.remaining_this_hour })}</span>
            <span className="hidden md:inline">{t("description", { count: data.scheduled, left: data.remaining_this_hour })}</span>
          </>
        ) : undefined
      }
      action={
        <>
          {viewAll}
          <div className="md:hidden">
            <WidgetMenu onRefresh={() => refresh("appointments")} />
          </div>
        </>
      }
    >
      {appointments.state === "loading" ? (
        <div aria-busy>
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      ) : appointments.state === "error" || !data ? (
        <LoadFailed onRetry={() => refresh("appointments")} />
      ) : data.rows.length === 0 ? (
        <EmptyState icon="calendar-2" title={t("empty")} description={t("emptyText")} className="py-8" />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("patient")}</TableHead>
                  <TableHead className="hidden w-37.5 lg:table-cell">{t("doctor")}</TableHead>
                  <TableHead className="w-16">{t("time")}</TableHead>
                  <TableHead className="w-30">{t("status")}</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">{t("actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar size="sm">
                          <AvatarFallback>{a.patient ? initials(name(a.patient)) : ""}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{a.patient ? name(a.patient) : ""}</p>
                          <p className="text-xs text-muted-foreground">{a.patient && <bdi dir="ltr">{t("mrn", { mrn: a.patient.mrn.replace(/^MRN-?/, "") })}</bdi>}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">{doctor(a.doctor)}</TableCell>
                    <TableCell className="tabular-nums">{a.start}</TableCell>
                    <TableCell>
                      <StatusBadge tone={TONE[BADGE[a.status]]}>{badge(a.status)}</StatusBadge>
                    </TableCell>
                    <TableCell>{a.patient && can("patients", "view") ? <RowMenuLive patientId={a.patient.id} /> : null}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="flex flex-col md:hidden">
            {data.rows.map((a) => (
              <li key={a.id} className="flex items-start gap-3 border-b py-3 last:border-0">
                <Avatar>
                  <AvatarFallback>{a.patient ? initials(name(a.patient)) : ""}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-sm font-medium text-foreground">{a.patient ? name(a.patient) : ""}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="tabular-nums">{a.start}</span> · {doctor(a.doctor)}
                  </p>
                  {a.patient && (
                    <p className="text-xs text-muted-foreground tabular-nums">
                      <bdi dir="ltr">{t("mrn", { mrn: a.patient.mrn.replace(/^MRN-?/, "") })}</bdi>
                    </p>
                  )}
                </div>
                <StatusBadge tone={TONE[BADGE[a.status]]}>{badge(a.status)}</StatusBadge>
              </li>
            ))}
          </ul>
        </>
      )}
    </Widget>
  )
}
