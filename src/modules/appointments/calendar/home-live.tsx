"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { arriveAtHomeVisit, leaveForHomeVisit, notHomeForHomeVisit, type ApiHomeVisitDetail } from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { bareMrn } from "@/lib/mrn"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { Icon, type IconName } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { IdentityDialog } from "@/modules/home-care/dialogs/arrive-live"
import { NotHomeDialog } from "@/modules/home-care/dialogs/not-home-live"
import { hhmm as clockOf } from "@/modules/home-care/live-text"
import { ltrRun } from "@/modules/home-care/parts"
import { patientHref } from "@/modules/patients/href"
import { hhmm } from "../data"
import { useHomeRefusal } from "../home-text"
import { DetailsShell, KV, NotConnected, type Shared } from "./overlays"

/** Only the address goes to the map, never who lives there. */
const mapsHref = (a: ApiHomeVisitDetail["address"]) => `https://maps.google.com/?q=${a.lat !== null && a.lng !== null ? `${a.lat},${a.lng}` : encodeURIComponent([a.street, a.district].filter(Boolean).join(", "))}`

/** Details of a home visit (HOM-06): On my way, Arrived and Complete visit for its nurse or therapist, the address, and the way it went. */
export function HomeDetails({ s, visit, open, onOpenChange }: { s: Shared; visit: ApiHomeVisitDetail; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { a, d } = s
  const t = useTranslations("appointments.home")
  const to = useTranslations("appointments.ov")
  const tc = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const [busy, setBusy] = React.useState(false)
  const role = visit.role === "therapist" ? "therapist" : "nurse"
  const status = a.status === "cancelled" ? "cancelled" : visit.status
  const live = status === "assigned" || status === "on_the_way"
  const edit = can("appointments", "edit")
  const range = `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`
  const time = (at: string | null) => (at ? ltrRun(clockOf(at)) : "—")

  const tone: StatusTone = status === "done" ? "success" : status === "not_home" || status === "cancelled" ? "destructive" : "info"
  const badge =
    status === "done"
      ? t("details.badge.completed", { time: time(visit.done_at) })
      : status === "at_patient"
        ? t("details.badge.arrived", { role, time: time(visit.arrived_at) })
        : t(`details.badge.${status === "assigned" ? "booked" : status === "on_the_way" ? "onTheWay" : status === "not_home" ? "notHome" : "cancelled"}`, { role, time: ltrRun(s.time) })

  const leave = () => {
    setBusy(true)
    leaveForHomeVisit(a.id)
      .then((r) => {
        s.after(r.data)
        s.reread()
        toast.success(t("details.ev.onTheWay", { role }), { description: t("notTold") })
      })
      .catch((e) => s.fail(e, leave))
      .finally(() => setBusy(false))
  }

  const next = visit.can.leave ? (
    <Button onClick={leave} loading={busy}>
      <Icon name="routing-2" size={24} />
      {t("details.onMyWay")}
    </Button>
  ) : visit.can.arrive ? (
    <Button onClick={() => s.go("arrive")}>
      <Icon name="house" size={24} />
      {t("details.arrived")}
    </Button>
  ) : visit.can.finish ? (
    <Button onClick={() => s.go("complete")}>
      <Icon name="tick-circle" size={24} />
      {t("details.complete")}
    </Button>
  ) : (status === "not_home" || status === "cancelled") && can("appointments", "create") ? (
    <Button asChild>
      <Link href={`/appointments/new?patient=${encodeURIComponent(a.patient.mrn)}&doctor=${a.doctor}`}>
        <Icon name="calendar-add" size={24} />
        {to("details.rebook")}
      </Link>
    </Button>
  ) : null
  const reschedule = edit && live && (
    <Button data-flow="ap-d-reschedule" variant="outline" onClick={() => s.go("reschedule")}>
      <Icon name="calendar-2" size={24} />
      {to("details.reschedule")}
    </Button>
  )

  const via = d.channel === "online" ? "online" : d.channel === "phone" ? "phone" : "desk"
  const who = d.booked_by?.name ?? "—"
  const bookedOn = d.booked_at ? dates.dayMonth(d.booked_at.slice(0, 10)) : "—"
  const plan = d.insurance ? [d.insurance.payer, d.insurance.class].filter(Boolean).join(" ") : null
  const service = d.service ? bi({ en: d.service.name_en, ar: d.service.name_ar }, locale) : a.reason ? bi(a.reason, locale) : "—"
  const { address } = visit

  const reached = status === "done" ? 4 : status === "at_patient" ? 3 : status === "on_the_way" ? 2 : 1
  type Step = { key: string; icon: IconName; title: string; meta: string; done: boolean; bad?: boolean; unconnected?: boolean }
  const notYet = t("details.ev.notYet")
  const ended = status === "not_home" || status === "cancelled"
  const steps: Step[] = [
    { key: "booked", icon: "calendar-add", title: t("details.ev.booked", { via }), meta: t("details.ev.bookedMeta", { who, date: bookedOn }), done: true },
    { key: "reminder", icon: "sms", title: t("details.ev.reminder"), meta: notYet, done: false, unconnected: true },
    { key: "onTheWay", icon: "routing-2", title: t("details.ev.onTheWay", { role }), meta: visit.left_at ? `${time(visit.left_at)} · ${t("notTold")}` : notYet, done: visit.left_at !== null },
    { key: "arrived", icon: "profile-2user", title: t("details.ev.arrived", { role }), meta: visit.arrived_at ? t("details.ev.arrivedMeta", { time: time(visit.arrived_at) }) : notYet, done: visit.arrived_at !== null },
    status === "not_home"
      ? { key: "notHome", icon: "close-circle", title: t("details.ev.notHome"), meta: dates.dayMonth(a.date), done: true, bad: true }
      : status === "cancelled"
        ? { key: "cancelled", icon: "close-circle", title: to("details.ev.cancelled"), meta: dates.dayMonth(a.date), done: true, bad: true }
        : { key: "completed", icon: "tick-square", title: t("details.ev.completed"), meta: visit.done_at ? t("details.ev.completedMeta", { time: time(visit.done_at) }) : notYet, done: reached === 4 },
  ]
  const shown = ended ? steps.filter((x) => x.done) : steps
  const lastDone = shown.reduce((i, x, k) => (x.done ? k : i), -1)
  const upNext = shown.findIndex((x, i) => i > lastDone && !x.unconnected)

  const body = (
    <div className="flex flex-col gap-4">
      <StatusBadge tone={tone}>{badge}</StatusBadge>
      <KV
        rows={[
          [to("details.dateTime"), `${s.when} · ${range}`],
          [t("details.staff"), s.doctorName],
          [t("details.where"), t("summary.whereValue", { label: t(`label.${address.label}`), district: address.district })],
          [to("details.service"), service],
          [to("details.insurance"), plan ? t("details.insured", { plan, fee: visit.fee }) : t("details.selfPay", { fee: visit.fee })],
          [to("details.bookedBy"), to("details.bookedByValue", { who, date: bookedOn, via: t(`details.bookedVia.${via}`) })],
        ]}
      />
      <section className="flex flex-col gap-2 rounded-lg border p-3" aria-label={t("details.address")}>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon name="house" size={20} className="text-primary" />
          {t("details.address")}
        </span>
        <span className="text-sm font-medium">{[address.district, address.street].filter(Boolean).join(locale === "ar" ? "، " : ", ")}</span>
        {(visit.access || visit.phone) && (
          <span className="text-xs text-muted-foreground">
            {visit.access}
            {visit.access && visit.phone && " · "}
            {visit.phone && <bdi dir="ltr">{visit.phone}</bdi>}
          </span>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" className="max-sm:h-11" asChild>
            <a href={mapsHref(address)} target="_blank" rel="noopener noreferrer">
              <Icon name="routing-2" size={24} />
              {t("details.openMaps")}
            </a>
          </Button>
          {visit.phone && (
            <Button variant="outline" size="sm" className="max-sm:h-11" asChild>
              <a href={`tel:${visit.phone.replace(/\s+/g, "")}`}>
                <Icon name="call" size={24} />
                {t("details.call")}
              </a>
            </Button>
          )}
        </div>
      </section>
      <span className="text-xs font-medium">{t("details.timeline")}</span>
      <ol className="flex flex-col">
        {shown.map((x, i) => {
          const current = i === lastDone && !x.bad
          return (
            <li key={x.key} className={cn("flex gap-2.5 py-1.5", !x.done && "opacity-60")}>
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full",
                  x.bad ? "bg-destructive-soft text-destructive-soft-foreground" : current ? "bg-success-soft text-success-soft-foreground" : i === upNext ? "bg-warning-soft text-warning-soft-foreground" : "bg-muted text-muted-foreground"
                )}
              >
                <Icon name={current ? "tick-circle" : x.icon} size={14} />
              </span>
              <span className="flex min-w-0 flex-col text-xs">
                <span className={cn("font-medium", !x.done && "text-muted-foreground")}>{x.title}</span>
                <span className="text-muted-foreground">{x.meta}</span>
                {x.unconnected && <NotConnected />}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        {edit && live && (
          <div className="flex flex-col items-start gap-1">
            <Button variant="outline" size="sm" disabled title={tc("thirdParty")}>
              <Icon name="sms" size={24} />
              {to("details.sendReminder")}
            </Button>
            <span className="text-xs text-muted-foreground">{tc("thirdParty")}</span>
          </div>
        )}
        {visit.can.not_home && (
          <Button variant="outline" size="sm" className="max-sm:h-11" onClick={() => s.go("notHome")}>
            <Icon name="close-circle" size={24} />
            {t("details.notHome")}
          </Button>
        )}
        {edit && live && (
          <Button variant="outline" size="sm" className="max-sm:h-11" onClick={() => s.go("cancel")}>
            {to("details.cancelAppt")}
          </Button>
        )}
        {can("patients", "view") && (
          <Button variant="ghost" size="sm" className="max-sm:h-11" asChild>
            <Link href={patientHref(String(a.patient.id))}>{to("details.openFile")}</Link>
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <DetailsShell
      open={open}
      onOpenChange={onOpenChange}
      header={
        <>
          <span className="text-lg font-semibold">{s.name}</span>
          <span className="text-xs text-muted-foreground">{t("details.meta", { mrn: bareMrn(a.patient.mrn), age: d.patient_facts.age ?? "—" })}</span>
        </>
      }
      footer={
        next || reschedule ? (
          <>
            {reschedule}
            {next}
          </>
        ) : null
      }
      body={body}
      label={range}
    />
  )
}

/** Arrived: the same check of the patient as the ambulance's (D433), then the visit is open and Complete visit follows. */
export function HomeArrive({ s, visit }: { s: Shared; visit: ApiHomeVisitDetail }) {
  const t = useTranslations("appointments.home")
  const refused = useHomeRefusal()
  return (
    <IdentityDialog
      patient={{ name_en: s.a.patient.name.en, name_ar: s.a.patient.name.ar }}
      born={visit.birth_date}
      adults={[]}
      minor={visit.needs_adult}
      refused={refused}
      save={async (body) => {
        const { data } = await arriveAtHomeVisit(s.a.id, body)
        s.after(data)
        toast.success(t("toast.arrived"), { description: t("toast.arrivedText", { staff: s.doctorName, time: ltrRun(clockOf(new Date())) }) })
      }}
      onOpenChange={() => {
        s.reread()
        s.go("details")
      }}
      onStale={s.reread}
    />
  )
}

/** Patient not home: two calls and ten minutes, as for the ambulance (D436). The visit is free. */
export function HomeNotHome({ s }: { s: Shared }) {
  const t = useTranslations("homeCare.notHome")
  const refused = useHomeRefusal()
  return (
    <NotHomeDialog
      refused={refused}
      save={async (body) => {
        const { data } = await notHomeForHomeVisit(s.a.id, body)
        s.after(data)
        toast.success(t("done", { name: s.name }))
      }}
      onOpenChange={() => {
        s.reread()
        s.go("details")
      }}
      onStale={s.reread}
    />
  )
}
