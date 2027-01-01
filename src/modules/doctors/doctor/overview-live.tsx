"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getDoctorOverview, onSessionEnded, type ApiDoctorOverview, type ApiMemberOverview, type ApiOverviewCredential, type ApiOverviewVisit } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { IfModule, isModuleEnabled } from "@/lib/modules"
import { VBars } from "@/components/reports/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ClinicTile } from "@/modules/clinics/parts"
import { clinicHref } from "@/modules/clinics/href"
import { patientHref } from "@/modules/patients/href"
import { CRED_TONE, languagesOf, type CredStatus } from "../data"
import { doctorHref } from "../href"
import { SetupChecklist } from "../setup-checklist"
import { STATUS_TONE, ltr, useDoctorText } from "../text"
import { AssignClinicLive } from "./assign-live"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"
import { LeaveCardLive } from "./leave-card-live"
import { MemberOverview } from "./overview-member"
import { useDaysLabel } from "./overview"

type Source = { state: "loading" | "error" | "missing" | "ready"; data: ApiDoctorOverview | ApiMemberOverview | null; reload: () => void; refresh: () => Promise<void> }

/** One GET fills the tab. `refresh` loads again without clearing the page (after Assign). */
function useLiveOverview(id: string): Source {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<ApiDoctorOverview | ApiMemberOverview | null>(null)
  const [failed, setFailed] = React.useState<"error" | "missing" | null>(null)
  const numeric = /^\d+$/.test(id) ? Number(id) : null

  React.useEffect(() => {
    if (numeric === null) return
    const ctl = new AbortController()
    getDoctorOverview(numeric, ctl.signal)
      .then((r) => {
        setFailed(null)
        setData(r.data)
      })
      .catch((e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        setFailed(e instanceof ApiError && e.status === 404 ? "missing" : "error")
      })
    const off = onSessionEnded(() => setData(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [numeric, attempt])

  const reload = React.useCallback(() => {
    setFailed(null)
    setAttempt((n) => n + 1)
  }, [])
  const refresh = React.useCallback(async () => {
    if (numeric === null) return
    try {
      setData((await getDoctorOverview(numeric)).data)
    } catch {
      /* the page keeps what it shows */
    }
  }, [numeric])

  if (numeric === null) return { state: "missing", data: null, reload, refresh }
  return { state: failed ?? (data ? "ready" : "loading"), data: failed ? null : data, reload, refresh }
}

const isMember = (d: ApiDoctorOverview | ApiMemberOverview): d is ApiMemberOverview => !("works_in" in d)

/**
 * Doctor page · Overview on the real session: one request fills the header, the checklist, today, the week, the month, works in and the
 * credentials; the Leave card reads its own request (DOC-04). Edit, Assign and Request follow the signed-in person's permissions.
 * Edit goes to Settings. A nurse or a therapist gets the parts that exist for them (DOC-12, D268).
 */
export function LiveOverview() {
  const id = useDoctorKey()
  const src = useLiveOverview(id)
  const data = src.data
  return (
    <>
      {data && <LiveDoctorHeader name={{ en: data.doctor.name_en, ar: data.doctor.name_ar }} doctorKey={id} />}
      <DoctorPage
        role={data && isMember(data) ? data.doctor.staff_role : "doctor"}
        actions={
          data ? (
            <>
              {data.can.edit && <EditLink id={data.doctor.id} />}
              {!isMember(data) && <BookVisit data={data} />}
            </>
          ) : undefined
        }
      >
        {src.state === "loading" ? (
          <Loading />
        ) : src.state === "error" ? (
          <LoadFailed onRetry={src.reload} />
        ) : !data ? (
          <NotFound />
        ) : isMember(data) ? (
          <MemberOverview data={data} />
        ) : (
          <Body data={data} refresh={src.refresh} />
        )}
      </DoctorPage>
    </>
  )
}

function Body({ data, refresh }: { data: ApiDoctorOverview; refresh: () => Promise<void> }) {
  const d = data.doctor
  // The licence step waits for SCFHS (D562): it is shown, but it does not keep the checklist open.
  const open = Object.entries(data.checklist).some(([k, v]) => k !== "licence" && !v)
  return (
    <>
      <LiveHeader data={data} />
      {open && <SetupChecklist done={data.checklist} doctorKey={String(d.id)} linkable={["schedule"]} unconnected={["licence"]} />}
      <div className="@container/ov">
        <div className="grid grid-cols-1 gap-4 @xl/ov:grid-cols-2 @5xl/ov:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/ov:items-start @5xl/ov:gap-6">
          <div className="contents @5xl/ov:flex @5xl/ov:flex-col @5xl/ov:gap-6">
            <Today data={data} className="order-1 @xl/ov:col-span-2 @5xl/ov:order-none" />
            <WeekLoad data={data} className="order-5 @xl/ov:self-start @5xl/ov:self-stretch @5xl/ov:order-none" />
            <Month data={data} className="order-4 @xl/ov:order-2 @xl/ov:col-span-2 @5xl/ov:order-none" />
          </div>
          <div className="contents @5xl/ov:flex @5xl/ov:flex-col @5xl/ov:gap-6">
            <WorksIn data={data} refresh={refresh} className="order-2 @xl/ov:order-3 @xl/ov:self-start @5xl/ov:self-stretch @5xl/ov:order-none" />
            <CredSummary data={data} className="order-3 @xl/ov:order-4 @xl/ov:self-start @5xl/ov:self-stretch @5xl/ov:order-none" />
            <LeaveCardLive
              doctor={{ id: d.id, name_en: d.name_en, name_ar: d.name_ar, clinic: d.clinic }}
              className="order-6 @xl/ov:self-start @5xl/ov:self-stretch @5xl/ov:order-none"
            />
          </div>
        </div>
      </div>
    </>
  )
}

/** Edit, to Settings. */
function EditLink({ id }: { id: number }) {
  const t = useTranslations("doctors.page")
  return (
    <Button variant="outline" asChild>
      <Link href={doctorHref(String(id), "settings")}>
        <Icon name="edit-2" size={24} />
        {t("edit")}
      </Link>
    </Button>
  )
}

/** Book visit: to the live booking page with this doctor chosen. */
function BookVisit({ data }: { data: ApiDoctorOverview }) {
  const t = useTranslations("doctors.page")
  const d = data.doctor
  const canBook = !data.book.blocked_by_credential && data.book.setup_done && d.active
  return (
    <IfModule id="appointments">
      {canBook && (
        <Button asChild>
          <Link href={`/appointments/new?doctor=${d.id}`}>
            <Icon name="calendar-add" size={24} />
            {t("book")}
          </Link>
        </Button>
      )}
    </IfModule>
  )
}

/** Widget / Doctor Header: avatar · name + status · title (· head of) · SCFHS no. + extension; fact chips at the end. */
function LiveHeader({ data }: { data: ApiDoctorOverview }) {
  const t = useTranslations("doctors.header")
  const { b, dates } = useDoctorText()
  const d = data.doctor
  const f = d.female ? "F" : ""
  const title = b({ en: d.title_en ?? "", ar: d.title_ar ?? "" })
  const clinic = d.clinic ? b({ en: d.clinic.name_en, ar: d.clinic.name_ar }) : ""
  const facts = [
    d.years_experience != null ? t("years", { n: d.years_experience }) : "",
    d.languages.length ? b(languagesOf(d.languages)) : "",
    d.accepts_new ? t(`acceptsNew${f}`) : t(`noNew${f}`),
  ].filter(Boolean)
  const s = data.status
  const label =
    s.kind === "in"
      ? t("statusRoom", { status: t("status.in"), room: s.room ?? d.room ?? "" })
      : s.kind === "later"
        ? t("status.later", { time: s.starts ?? "" })
        : s.kind === "leave"
          ? t("status.leave", { date: s.back_on ? dates.dayMonth(s.back_on) : "" })
          : t("status.off")
  return (
    <section className="@container/hd rounded-xl border bg-card p-5">
      <div className="flex flex-col gap-4 @4xl/hd:flex-row @4xl/hd:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <Avatar size="lg" className="size-13">
            <AvatarFallback>{d.initials}</AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-col items-start gap-1 @4xl/hd:flex-row @4xl/hd:items-center @4xl/hd:gap-2">
              <h2 className="text-xl font-semibold">{b({ en: d.name_en, ar: d.name_ar })}</h2>
              <StatusBadge tone={STATUS_TONE[s.kind]}>{ltr(label)}</StatusBadge>
            </div>
            <p className="text-sm text-muted-foreground">{d.head_of_clinic_id !== null && d.head_of_clinic_id === d.clinic?.id ? t(`head${f}`, { title, clinic }) : title}</p>
            {d.scfhs && <p className="text-xs text-muted-foreground tabular-nums">{t("ids", { no: d.scfhs, ext: d.ext || "none" })}</p>}
          </div>
        </div>
        <ul className="flex flex-wrap gap-1.5 @4xl/hd:w-90 @4xl/hd:justify-end">
          {facts.map((x) => (
            <li key={x} className="inline-flex h-6 items-center rounded-full border bg-card px-2.5 text-xs font-medium text-foreground">
              {ltr(x)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const VISIT_TONE: Record<ApiOverviewVisit["state"], "success" | "info" | "warning" | "neutral"> = {
  done: "success",
  inRoom: "info",
  waiting: "warning",
  checkedIn: "warning",
  booked: "neutral",
}

/** Widget / Doctor Today: time · patient over reason · status. Day view → Appointments. Names show only to a person who may read patients. */
function Today({ data, className }: { data: ApiDoctorOverview; className?: string }) {
  const t = useTranslations("doctors.today")
  const th = useTranslations("doctors.header")
  const { b, dates } = useDoctorText()
  const { today, status, doctor } = data
  const list = today.rows
  const statusText =
    status.kind === "in" ? th("status.in") : status.kind === "later" ? th("status.later", { time: status.starts ?? "" }) : status.kind === "leave" ? th("status.leave", { date: status.back_on ? dates.dayMonth(status.back_on) : "" }) : th("status.off")
  const away = status.kind === "leave" ? t("awayLeave", { date: status.back_on ? dates.dayMonth(status.back_on) : "" }) : status.kind === "off" ? t("awayOff") : undefined
  const firstLive = list.findIndex((v) => v.state !== "done")
  return (
    <Widget
      title={t("title")}
      description={
        list.length === 0
          ? ltr(statusText)
          : status.kind === "later"
            ? t("textLater", { booked: today.booked, time: status.starts ?? "" })
            : today.next_free
              ? t("text", { seen: today.seen, booked: today.booked, time: today.next_free })
              : t("textNoFree", { seen: today.seen, booked: today.booked })
      }
      className={cn("gap-2 p-4 md:p-5", className)}
      action={
        <IfModule id="appointments">
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" asChild>
            <Link href={`/appointments?view=day&date=${data.week.today}`}>
              {t("dayView")}
              <Icon name="arrow-right-1" size={16} />
            </Link>
          </Button>
        </IfModule>
      }
    >
      {list.length === 0 ? (
        <EmptyState icon="calendar-2" title={t("empty")} description={away} className="py-6" />
      ) : (
        <ul className="flex flex-col divide-y">
          {list.map((v, i) => (
            <li key={v.id} className={cn("flex items-center gap-3 py-2.5", i < firstLive && i < 2 && "hidden @lg/widget:flex")}>
              <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{v.time}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">
                  {v.patient ? (
                    <Link href={patientHref(String(v.patient.id))} className="rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {b({ en: v.patient.name_en, ar: v.patient.name_ar })}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">{t("patientHidden")}</span>
                  )}
                </span>
                {v.reason && <span className="truncate text-xs text-muted-foreground">{b(v.reason)}</span>}
              </div>
              <StatusBadge tone={VISIT_TONE[v.state]}>{t(`state.${v.state}`, { room: doctor.room ?? "", n: v.waited ?? 0 })}</StatusBadge>
            </li>
          ))}
        </ul>
      )}
    </Widget>
  )
}

/** Widget / Doctor Week Load: booked per day on the days the doctor has hours (D96), today highlighted. */
function WeekLoad({ data, className }: { data: ApiDoctorOverview; className?: string }) {
  const t = useTranslations("doctors.week")
  const { dates } = useDoctorText()
  const w = data.week
  const vals = w.days.map((x) => x.booked)
  const vmax = Math.max(24, Math.ceil(Math.max(...vals) / 6) * 6)
  const at = w.days.findIndex((x) => x.date === w.today)
  return (
    <Widget title={t("title")} description={ltr(t("text", { range: dates.dayRange(w.from, w.to).replace(" – ", "–") }))} className={cn("gap-4 p-4 md:p-5", className)}>
      <VBars values={vals} labels={w.days.map((x) => dates.weekdayShort(x.date))} vmax={vmax} highlight={at >= 0 ? at : undefined} height={150} ariaLabel={t("title")} />
    </Widget>
  )
}

/** Widget / Doctor Month: Visits · Avg consult · No-show · Rating. The rating has no source yet (reviews are not built). */
function Month({ data, className }: { data: ApiDoctorOverview; className?: string }) {
  const t = useTranslations("doctors.month")
  const tc = useTranslations("common.availability")
  const { dates, b } = useDoctorText()
  const m = data.month
  const clinic = data.doctor.clinic ? b({ en: data.doctor.clinic.name_en, ar: data.doctor.clinic.name_ar }) : ""
  const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0")
  const items = [
    {
      k: "visits",
      label: t("visits"),
      value: m.visits.toLocaleString("en"),
      cap: m.visits_change_pct === null ? "" : t("visitsDelta", { d: sign(m.visits_change_pct), month: dates.month(`${m.previous_month}-15`) }),
      good: (m.visits_change_pct ?? 0) >= 0 && m.visits_change_pct !== null,
    },
    {
      k: "consult",
      label: t("consult"),
      value: m.consult_minutes === null ? "–" : t("min", { n: m.consult_minutes }),
      cap: m.clinic_consult_minutes === null ? "" : t("clinicMin", { n: m.clinic_consult_minutes }),
      good: false,
    },
    {
      k: "noShow",
      label: t("noShow"),
      value: m.no_show_pct === null ? "–" : `${m.no_show_pct}%`,
      cap: m.clinic_no_show_pct === null ? "" : t("clinicPct", { n: m.clinic_no_show_pct }),
      good: m.no_show_pct !== null && m.clinic_no_show_pct !== null && m.no_show_pct <= m.clinic_no_show_pct,
    },
    { k: "rating", label: t("rating"), value: "–", cap: tc("notAvailable"), good: false },
  ]
  return (
    <Widget
      title={t("title")}
      description={ltr(t("text", { range: dates.dayRange(m.from, m.to).replace(" – ", "–"), clinic }))}
      className={cn("gap-4 p-4 md:p-5", className)}
    >
      <div className="grid grid-cols-2 gap-3 @2xl/widget:grid-cols-4">
        {items.map((it) => (
          <div key={it.k} className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-muted p-3">
            <span className="text-xs text-muted-foreground">{it.label}</span>
            <span className="text-lg font-semibold text-foreground tabular-nums">{ltr(it.value)}</span>
            <span className={cn("text-xs tabular-nums", it.good ? "text-success" : "text-muted-foreground")}>{it.k === "rating" ? it.cap : ltr(it.cap)}</span>
          </div>
        ))}
      </div>
    </Widget>
  )
}

/** Widget / Doctor Works In: the main clinic, telehealth, the clinics assigned with Assign. */
function WorksIn({ data, refresh, className }: { data: ApiDoctorOverview; refresh: () => Promise<void>; className?: string }) {
  const t = useTranslations("doctors.works")
  const tx = useTranslations("doctors.worksExtra")
  const tr = useTranslations("doctors.assign.roles")
  const tp = useTranslations("doctors.profile")
  const { b, dates } = useDoctorText()
  const daysLabel = useDaysLabel()
  const [assigning, setAssigning] = React.useState(false)
  const d = data.doctor
  const w = data.works_in
  const f = d.female ? "F" : ""
  const clinicsOn = isModuleEnabled("clinics")
  const name = d.clinic ? b({ en: d.clinic.name_en, ar: d.clinic.name_ar }) : ""
  const head = d.head_of_clinic_id !== null && d.head_of_clinic_id === d.clinic?.id
  const count = (d.clinic ? 1 : 0) + (w.telehealth ? 1 : 0) + new Set(w.assignments.map((a) => a.clinic.id)).size
  return (
    <Widget
      title={t(`title${f}`)}
      description={t("text", { clinics: count, h: w.hours_total })}
      className={cn("gap-2 p-5", className)}
      action={
        clinicsOn &&
        data.can.assign && (
          <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => setAssigning(true)}>
            <Icon name="add" size={16} />
            {tx("assign")}
          </Button>
        )
      }
    >
      <ul className="flex flex-col divide-y">
        {d.clinic && (
          <li className="flex items-center gap-2.5 py-2.5">
            <ClinicTile icon="hospital" tone="accent" className="size-9" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{head ? t(`head${f}`, { clinic: name }) : t("member", { clinic: name })}</span>
              <span className="truncate text-xs text-muted-foreground tabular-nums">
                {ltr(w.clinic_days.length ? t("where", { days: daysLabel(w.clinic_days), room: d.room ?? "" }) : tp("roomValue", { n: d.room ?? "" }))}
              </span>
            </div>
            {clinicsOn && (
              <Button variant="ghost" size="icon-sm" asChild>
                <Link href={clinicHref(String(d.clinic.id))} aria-label={t("openClinic", { clinic: name })}>
                  <Icon name="arrow-right-1" size={16} />
                </Link>
              </Button>
            )}
          </li>
        )}
        {w.telehealth && (
          <li className="flex items-center gap-2.5 py-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
              <Icon name="video" size={18} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{t("telehealth")}</span>
              <span className="truncate text-xs text-muted-foreground tabular-nums">
                {ltr(t("teleWhere", { days: daysLabel(w.telehealth.days), hours: `${w.telehealth.from}–${w.telehealth.to}` }))}
              </span>
            </div>
          </li>
        )}
        {w.assignments.map((a) => {
          const clinic = b({ en: a.clinic.name_en, ar: a.clinic.name_ar })
          const started = a.starts_on <= data.week.today
          return (
            <li key={a.id} className="flex items-center gap-2.5 py-2.5">
              <ClinicTile icon="hospital" tone="muted" className="size-9" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{tx("assigned", { clinic, role: tr(a.role, { grade: d.grade }) })}</span>
                <span className="truncate text-xs text-muted-foreground tabular-nums">
                  {ltr(tx("assignedWhere", { day: a.day, hours: `${a.from}–${a.to}`, room: a.room ?? "" }) + (started ? "" : tx("startsOn", { date: dates.dayMonth(a.starts_on) })))}
                </span>
              </div>
              {clinicsOn && (
                <Button variant="ghost" size="icon-sm" asChild>
                  <Link href={clinicHref(String(a.clinic.id))} aria-label={t("openClinic", { clinic })}>
                    <Icon name="arrow-right-1" size={16} />
                  </Link>
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {assigning && <AssignClinicLive data={data} refresh={refresh} onOpenChange={(o) => !o && setAssigning(false)} />}
    </Widget>
  )
}

const credStatus = (c: ApiOverviewCredential): CredStatus => (c.days < 0 ? "expired" : c.days <= 45 ? "due" : c.days <= 60 ? "soon" : "valid")

/** Widget / Doctor Credentials Summary: up to 4 credentials, the due ones first. View all → Credentials tab. */
function CredSummary({ data, className }: { data: ApiDoctorOverview; className?: string }) {
  const t = useTranslations("doctors.creds")
  const { dates } = useDoctorText()
  return (
    <Widget
      title={t("title")}
      description={t("text", { n: data.credentials.due })}
      className={cn("gap-2 p-5", className)}
      action={
        <Button variant="ghost" size="sm" className="-me-2 shrink-0" asChild>
          <Link href={doctorHref(String(data.doctor.id), "credentials")}>
            {t("viewAll")}
            <Icon name="arrow-right-1" size={16} />
          </Link>
        </Button>
      }
    >
      <ul className="flex flex-col divide-y">
        {data.credentials.rows.map((c) => {
          const s = credStatus(c)
          return (
            <li key={c.type} className="flex items-center gap-2.5 py-2.5">
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">
                  <bdi>{t(`name.${c.type}`)}</bdi>
                </span>
                <span className="truncate text-xs text-muted-foreground tabular-nums">{t("until", { date: dates.short(c.expires) })}</span>
              </div>
              <StatusBadge tone={CRED_TONE[s]}>{s === "valid" ? t("status.valid") : s === "expired" ? t("status.expired") : t("status.left", { n: c.days })}</StatusBadge>
            </li>
          )
        })}
      </ul>
    </Widget>
  )
}

function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="flex items-center gap-3.5 rounded-xl border bg-card p-5">
        <Skeleton className="size-13 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 @5xl:grid-cols-[minmax(0,1fr)_22.5rem]">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </div>
    </div>
  )
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("doctors.scheduleTab")
  const tr = useTranslations("common.actions")("tryAgain")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        description={t("loadFailedText")}
        className="py-10"
        actions={
          <Button variant="outline" onClick={onRetry}>
            {tr}
          </Button>
        }
      />
    </div>
  )
}

function NotFound() {
  const t = useTranslations("doctors.page")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState
        icon="people"
        title={t("notFoundTitle")}
        description={t("notFoundText")}
        className="py-16"
        actions={
          <Button variant="outline" asChild>
            <Link href="/doctors">
              <Icon name="arrow-left" size={16} />
              {t("backToList")}
            </Link>
          </Button>
        }
      />
    </div>
  )
}
