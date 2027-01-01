"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import {
  ApiError,
  getDoctorSchedule,
  getMoveSlots,
  onSessionEnded,
  saveBookingSettings,
  toggleDoctorDay,
  type AffectedDecisions,
  type ApiBookingSettingsPatch,
  type ApiDoctorSchedule,
  type ApiWeek,
  type ApiWeekday,
  type HoursInput,
} from "@/lib/api"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useAffectedFlow, type LoadSlots } from "../affected-bookings"
import { AffectedBookingsDialog } from "../affected-plan"
import { LiveHoursDialog } from "../live-hours"
import { usePlanOutcome } from "../plan-outcome"
import { useSignedInPermission } from "../permissions"
import { WEEKDAYS, type DoctorBooking, type Shift, type Weekday } from "../data"
import { useDoctorText } from "../text"
import { todayIso, useWriteError } from "../schedule-shared"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"
import { LeaveCardLive } from "./leave-card-live"
import { BookingSettingsView, OtherClinicChip, WeekHoursView } from "./schedule"

/** The API's week as the cards draw it. */
const weekOf = (w: ApiWeek): Record<Weekday, Shift[]> =>
  Object.fromEntries(WEEKDAYS.map((d) => [d, w[d].map((s) => ({ from: s.from, to: s.to, room: s.room ?? undefined, telehealth: s.telehealth || undefined }))])) as Record<Weekday, Shift[]>

/** The week as the API takes it (the shifts of a day in the order shown). */
export const hoursWeekOf = (w: ApiWeek): HoursInput["week"] => Object.fromEntries(WEEKDAYS.map((d) => [d, w[d].map((s) => ({ from: s.from, to: s.to, room: s.room, telehealth: s.telehealth }))]))

type Source = { state: "loading" | "error" | "missing" | "ready"; data: ApiDoctorSchedule | null; reload: () => void; refresh: () => Promise<void> }

/** One GET fills the tab. `refresh` loads again without clearing the page (after a save). */
function useLiveSchedule(id: string): Source {
  const [attempt, setAttempt] = React.useState(0)
  const [data, setData] = React.useState<ApiDoctorSchedule | null>(null)
  const [failed, setFailed] = React.useState<"error" | "missing" | null>(null)
  const numeric = /^\d+$/.test(id) ? Number(id) : null

  React.useEffect(() => {
    if (numeric === null) return
    const ctl = new AbortController()
    getDoctorSchedule(numeric, ctl.signal)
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
      setData((await getDoctorSchedule(numeric)).data)
    } catch {
      /* the page keeps what it shows; the next change or a reload fetches it again */
    }
  }, [numeric])

  if (numeric === null) return { state: "missing", data: null, reload, refresh }
  return { state: failed ?? (data ? "ready" : "loading"), data: failed ? null : data, reload, refresh }
}

/**
 * Doctor page · Schedule on the real session: one request fills the weekly hours and the booking settings. Day switches,
 * Edit hours and the booking settings are saved by the API; a change that leaves booked patients outside the hours lists
 * them first and waits for a decision on each (D27, D57, D91). Changing needs the doctors edit permission. The Leave card
 * waits for its own story (DOC-04) and stays switched off.
 */
export function LiveSchedule() {
  const id = useDoctorKey()
  const src = useLiveSchedule(id)
  const data = src.data
  return (
    <>
      {data && <LiveDoctorHeader name={{ en: data.doctor.name_en, ar: data.doctor.name_ar }} doctorKey={id} />}
      <DoctorPage role={data?.doctor.staff_role}>
        {src.state === "loading" ? (
          <Loading />
        ) : src.state === "error" ? (
          <LoadFailed onRetry={src.reload} />
        ) : !data ? (
          <NotFound />
        ) : (
          <div className="@container/sc">
            <div className="grid grid-cols-1 gap-4 @xl/sc:grid-cols-2 @5xl/sc:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/sc:items-start @5xl/sc:gap-6">
              <LiveHours id={id} data={data} refresh={src.refresh} className="@xl/sc:col-span-2 @5xl/sc:col-span-1" />
              <div className="contents @5xl/sc:flex @5xl/sc:flex-col @5xl/sc:gap-6">
                <LiveSettings id={id} data={data} refresh={src.refresh} className="@xl/sc:self-start @5xl/sc:self-stretch" />
                <LeaveCardLive doctor={{ id: data.doctor.id, name_en: data.doctor.name_en, name_ar: data.doctor.name_ar, clinic: data.doctor.clinic ? { id: data.doctor.clinic.id, name_en: data.doctor.clinic.name_en, name_ar: data.doctor.clinic.name_ar } : null }} className="@xl/sc:self-start @5xl/sc:self-stretch" />
              </div>
            </div>
          </div>
        )}
      </DoctorPage>
    </>
  )
}

type Props = { id: string; data: ApiDoctorSchedule; refresh: () => Promise<void>; className?: string }

/** The slots a booking can move to on a day, from the slots engine. `week` makes it answer inside a change that is not saved yet. */
function useSlotLoader(id: string, extra?: { applies_from: string; week: HoursInput["week"] }): LoadSlots {
  const key = JSON.stringify(extra ?? null)
  return React.useCallback(
    async (date, booking, signal) => {
      const body = { date, appointment_id: booking.id, ...(JSON.parse(key) as { applies_from?: string; week?: HoursInput["week"] } | null) }
      return (await getMoveSlots(id, body, signal)).data.slots.map((s) => s.start)
    },
    [id, key]
  )
}

/* ================================================================== weekly hours */

function LiveHours({ id, data, refresh, className }: Props) {
  const t = useTranslations("doctors.hours")
  const ts = useTranslations("doctors.scheduleTab")
  const canEdit = useSignedInPermission(["doctors.edit", "doctors.edit.own"])
  const writeError = useWriteError()
  const flow = useAffectedFlow()
  const outcome = usePlanOutcome(id, refresh)
  const [editing, setEditing] = React.useState(false)
  const [pending, setPending] = React.useState<Weekday | null>(null)
  const [dayOf, setDayOf] = React.useState<{ day: Weekday; on: boolean } | null>(null)
  const { b } = useDoctorText()
  const locale = useLocale()
  const dates = useDates()
  // Hours saved to start later are not in the week yet: the nearest one is named on the card.
  const next = data.versions.reduce<string | null>((first, v) => (v.applies_from > todayIso() && (!first || v.applies_from < first) ? v.applies_from : first), null)
  const coming = !next ? undefined : locale === "ar" ? dates.weekday(next) : `${dates.weekdayShort(next)} ${dates.dayMonth(next)}`
  const clinic = data.doctor.clinic ? b({ en: data.doctor.clinic.name_en, ar: data.doctor.clinic.name_ar }) : ""
  const week = React.useMemo(() => weekOf(data.week), [data.week])
  const booked = React.useMemo(() => data.booked as Partial<Record<Weekday, number>>, [data.booked])
  // Shifts in other clinics (Assign clinic): dashed chips beside the day's own shifts.
  const others = React.useMemo(() => data.other_clinics, [data.other_clinics])
  const onDay = (day: Weekday) => others.filter((o) => o.day === day)

  // The slots the booking can move to once the day is off.
  const without = dayOf ? { applies_from: todayIso(), week: hoursWeekOf({ ...data.week, [dayOf.day as ApiWeekday]: [] }) } : undefined
  const loadSlots = useSlotLoader(id, without)

  const toggle = async (day: Weekday, on: boolean) => {
    setPending(day)
    setDayOf({ day, on })
    const name = t(`days.${day}`)
    const err = await flow.start(async (d) => {
      const done = await toggleDoctorDay(id, day, on, d)
      await refresh()
      outcome.report(done.data)
      toast.success(on ? t("dayOn", { day: name }) : t("dayOff", { day: name }), { description: on ? t("dayOnText", { day: name }) : t("dayOffText", { day: name }) })
    })
    setPending(null)
    if (err) toast.error(ts("saveFailed"), { description: writeError(err), retry: () => void toggle(day, on) })
  }
  const closeFlow = () => {
    flow.cancel()
    setDayOf(null)
  }
  return (
    <WeekHoursView
      week={week}
      coming={coming}
      booked={booked}
      clinic={clinic}
      room={data.doctor.room ?? ""}
      extra={(day) => onDay(day).map((o) => <OtherClinicChip key={o.id} from={o.from} to={o.to} clinic={b({ en: o.clinic.name_en, ar: o.clinic.name_ar })} />)}
      hasExtra={(day) => onDay(day).length > 0}
      onToggle={toggle}
      onEdit={() => setEditing(true)}
      readOnly={!canEdit}
      pending={pending}
      className={className}
    >
      {editing && <LiveHoursDialog id={id} data={data} refresh={refresh} onOpenChange={(o) => !o && setEditing(false)} onResult={outcome.report} />}
      {outcome.node}
      {flow.list && dayOf && (
        <AffectedBookingsDialog
          list={flow.list}
          candidates={flow.candidates}
          clinic={clinic}
          title={ts("affectedDayTitle", { day: t(`days.${dayOf.day}`) })}
          description={ts("affectedDayText", { day: t(`days.${dayOf.day}`) })}
          busy={flow.busy}
          error={flow.error ? writeError(flow.error) : null}
          loadSlots={loadSlots}
          onConfirm={(d: AffectedDecisions) => void flow.confirm(d)}
          onCancel={closeFlow}
        />
      )}
    </WeekHoursView>
  )
}

/* ================================================================== booking settings */

function LiveSettings({ id, data, refresh, className }: Props) {
  const ts = useTranslations("doctors.scheduleTab")
  const canEdit = useSignedInPermission(["doctors.edit", "doctors.edit.own"])
  const writeError = useWriteError()
  const flow = useAffectedFlow()
  const outcome = usePlanOutcome(id, refresh)
  const { b } = useDoctorText()
  const [draft, setDraft] = React.useState<Partial<DoctorBooking>>({})
  const [refused, setRefused] = React.useState<string | null>(null)
  const loadSlots = useSlotLoader(id)
  const bk = data.booking
  const booking: Omit<DoctorBooking, "maxPerDay"> & { maxPerDay: number | null } = {
    visitMin: "visitMin" in draft ? (draft.visitMin ?? null) : bk.visit_min,
    maxPerDay: draft.maxPerDay ?? bk.max_per_day,
    online: false,
    nabdi: false,
    acceptsNew: draft.acceptsNew ?? bk.accepts_new,
    telehealth: draft.telehealth ?? bk.telehealth,
  }
  const teleDays = WEEKDAYS.filter((w) => data.week[w].some((s) => s.telehealth))

  const change = async (patch: Partial<DoctorBooking>) => {
    const body: ApiBookingSettingsPatch = {}
    if ("visitMin" in patch) body.visit_min = patch.visitMin ?? null
    if (patch.maxPerDay !== undefined) body.max_per_day = patch.maxPerDay
    if (patch.acceptsNew !== undefined) body.accepts_new = patch.acceptsNew
    if (patch.telehealth !== undefined) body.telehealth = patch.telehealth
    setRefused(null)
    setDraft((d) => ({ ...d, ...patch }))
    const err = await flow.start(async (d) => {
      const r = await saveBookingSettings(id, body, d)
      await refresh()
      setDraft({})
      outcome.report(r.data)
      toast.success(
        ts("settingsSaved"),
        r.data.cancelled ? { description: ts("planSummary", { moved: r.data.moved ?? 0, cancelled: r.data.cancelled, kept: r.data.kept ?? 0 }) } : r.data.moved || r.data.kept ? { description: ts("movedKept", { moved: r.data.moved ?? 0, kept: r.data.kept ?? 0 }) } : undefined
      )
    })
    if (err) {
      setDraft({})
      if (err.code === "settings_refused" && err.refusal) setRefused(writeError(err))
      else toast.error(ts("saveFailed"), { description: writeError(err), retry: () => void change(patch) })
    }
  }
  const closeFlow = () => {
    flow.cancel()
    setDraft({})
  }

  return (
    <>
      <BookingSettingsView
        female={data.doctor.female}
        booking={booking}
        rule={bk.clinic_visit_min}
        teleDays={teleDays}
        onChange={(p) => void change(p)}
        readOnly={!canEdit}
        onlineOff
        notice={
          refused ? (
            <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
              {refused}
            </p>
          ) : undefined
        }
        className={className}
      />
      {flow.list && (
        <AffectedBookingsDialog
          list={flow.list}
          candidates={flow.candidates}
          clinic={data.doctor.clinic ? b({ en: data.doctor.clinic.name_en, ar: data.doctor.clinic.name_ar }) : ""}
          title={ts("affectedSettingsTitle")}
          description={ts("affectedSettingsText")}
          busy={flow.busy}
          error={flow.error ? writeError(flow.error) : null}
          loadSlots={loadSlots}
          onConfirm={(d: AffectedDecisions) => void flow.confirm(d)}
          onCancel={closeFlow}
        />
      )}
      {outcome.node}
    </>
  )
}

/* ================================================================== leave, states */

function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
        <Skeleton className="h-5 w-48" />
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 md:p-5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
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
      <EmptyState icon="people" title={t("notFoundTitle")} description={t("notFoundText")} className="py-16" />
    </div>
  )
}
