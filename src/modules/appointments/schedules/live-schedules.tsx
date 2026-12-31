"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import type { DateRange } from "react-day-picker"

import { cn } from "@/lib/utils"
import {
  createTimeOff,
  getMoveSlots,
  listDoctors,
  previewTimeOff,
  withdrawLeave,
  type AffectedDecisions,
  type ApiScheduleDoctor,
  type ApiTimeOffPreview,
  type ApiTimeOffReason,
  type ApiTimeOffSaved,
} from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DateRangePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useAffectedFlow, type LoadSlots } from "@/modules/doctors/affected-bookings"
import { AffectedBookingsDialog } from "@/modules/doctors/affected-plan"
import { usePlanOutcome } from "@/modules/doctors/plan-outcome"
import { useSignedInPermission } from "@/modules/doctors/permissions"
import { useWriteError } from "@/modules/doctors/schedule-shared"
import { CalendarExportDialog } from "../calendar/calendar-export"
import { loadTimeOffDoctors, type TimeOffDoctor } from "./time-off-doctors"
import { addDays, isoOfPicked, toDate } from "../data"
import { AppointmentsFrame } from "../frame"
import { hoursText, leaveRangeText } from "./hours-text"
import { ScheduleRowView, type RowCell } from "./schedule-row"
import { useSchedules } from "./use-schedules"

const REASONS: ApiTimeOffReason[] = ["annual", "sick", "training", "personal", "other"]

/** Appointments · Doctor schedules on the API: the doctors' week, today's load and time off from one request, and Add time off. */
export function LiveSchedules() {
  const t = useTranslations("appointments.schedules")
  const tc = useTranslations("common")
  const locale = useLocale()
  const dates = useDates()
  const { page, failed, reload, hasMore, more, loadingMore, moreFailed } = useSchedules()
  const canAdd = useSignedInPermission(["doctors.create", "doctors.create.own", "doctors.leave.request.own"])
  const [adding, setAdding] = React.useState(false)
  const [exporting, setExporting] = React.useState(false)
  // What a plan for a long list did stays on screen after the form closes; a queued plan is polled by the doctor's id.
  const [planDoctor, setPlanDoctor] = React.useState("0")
  const refresh = React.useCallback(async () => reload(), [reload])
  const outcome = usePlanOutcome(planDoctor, refresh)
  const onSaved = (doctorId: number, r: ApiTimeOffSaved) => {
    setPlanDoctor(String(doctorId))
    outcome.report(r)
    reload()
  }

  const branch = page?.meta.branch
  const branchName = branch ? (locale === "ar" ? (branch.name_ar ?? branch.name_en) : branch.name_en) : null

  return (
    <AppointmentsFrame api onExport={page ? () => setExporting(true) : undefined}>
      <section className="@container/sched flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <header className="flex items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-lg font-semibold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">{branchName ? t("subtitleBranch", { branch: branchName }) : t("subtitle")}</p>
          </div>
          {canAdd && page && page.data.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Icon name="calendar-add" size={24} />
              {t("addTimeOff")}
            </Button>
          )}
        </header>
        {!page && !failed && (
          <div className="flex flex-col gap-4" role="status" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        )}
        {failed && !page && (
          <EmptyState
            icon="warning-2"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            actions={
              <Button variant="outline" onClick={reload}>
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        )}
        {page && page.data.length === 0 && <EmptyState icon="calendar-2" title={t("empty")} description={t("emptyText")} />}
        {page && page.data.length > 0 && (
          <ul className="flex flex-col">
            {page.data.map((d) => (
              <LiveRow key={d.id} doctor={d} />
            ))}
          </ul>
        )}
        {page && hasMore && (
          <div className="flex items-center gap-3 pt-3">
            <p className="flex-1 text-xs text-muted-foreground tabular-nums">{t("showing", { shown: page.data.length, total: page.meta.total })}</p>
            {moreFailed && <p className="text-xs text-destructive">{t("moreFailed")}</p>}
            <Button variant="outline" size="sm" loading={loadingMore} onClick={more}>
              {t("showMore")}
            </Button>
          </div>
        )}
      </section>
      {adding && page && <LiveTimeOffDialog today={page.meta.today} onClose={() => setAdding(false)} onSaved={onSaved} onUndone={reload} />}
      {outcome.node}
      {exporting && page && (
        <CalendarExportDialog
          open={exporting}
          onOpenChange={setExporting}
          from={page.meta.week_start}
          to={page.meta.week_end}
          doctors={[]}
        allDoctors
          count={null}
          rangeLabel={dates.dayRange(page.meta.week_start, page.meta.week_end)}
          fileStem={`schedules-week-${page.meta.week_start}`}
        />
      )}
    </AppointmentsFrame>
  )
}

function LiveRow({ doctor }: { doctor: ApiScheduleDoctor }) {
  const t = useTranslations("appointments.schedules")
  const locale = useLocale()
  const dates = useDates()
  const cells: RowCell[] = doctor.week.map((c) => ({ day: c.date, state: c.state, text: c.state === "hours" ? hoursText(c.shifts) : undefined }))
  const clinic = doctor.clinic ? (locale === "ar" ? (doctor.clinic.name_ar ?? doctor.clinic.name_en) : doctor.clinic.name_en) : "—"
  return (
    <ScheduleRowView
      initials={doctor.initials}
      name={locale === "ar" ? (doctor.name_ar ?? doctor.name_en) : doctor.name_en}
      sub={t("clinicSlots", { clinic, n: doctor.slot_minutes })}
      cells={cells}
      load={[doctor.load.used, doctor.load.total]}
      leaves={doctor.time_off.map((o) => ({ id: o.id, range: leaveRangeText(dates, o.from, o.to), pending: o.status === "pending" }))}
    />
  )
}

/** Overlay · Add time off on the API: doctor · dates · reason, the booked-patients note, then Save time off (Undo in the toast). */
function LiveTimeOffDialog({ today, onClose, onSaved, onUndone }: { today: string; onClose: () => void; onSaved: (doctorId: number, r: ApiTimeOffSaved) => void; onUndone: () => void }) {
  const t = useTranslations("appointments.schedules.timeOff")
  const tc = useTranslations("common")
  const locale = useLocale()
  const dates = useDates()
  const writeError = useWriteError()
  const flow = useAffectedFlow()
  const canApprove = useSignedInPermission(["doctors.approve", "doctors.approve.own"])
  // Every doctor of the branch, not the rows shown so far: the list on the page is paged (D84).
  const [options, setOptions] = React.useState<TimeOffDoctor[] | null>(null)
  const nameOf = React.useCallback((d: TimeOffDoctor) => (locale === "ar" ? (d.name_ar ?? d.name_en) : d.name_en), [locale])

  const [doctorId, setDoctorId] = React.useState<number | null>(null)
  React.useEffect(() => {
    const ctl = new AbortController()
    loadTimeOffDoctors((n) => listDoctors({ search: "", clinicId: null, staffRole: "doctor" }, n, 100, ctl.signal), canApprove).then(
      (rows) => {
        setOptions(rows)
        setDoctorId((id) => id ?? rows[0]?.id ?? null)
      },
      () => {
        if (!ctl.signal.aborted) setOptions([])
      }
    )
    return () => ctl.abort()
  }, [canApprove])
  const [range, setRange] = React.useState<DateRange | undefined>(() => ({ from: toDate(addDays(today, 13)), to: toDate(addDays(today, 15)) }))
  const [reason, setReason] = React.useState<ApiTimeOffReason>("annual")
  const [tried, setTried] = React.useState(false)
  const [answer, setAnswer] = React.useState<{ key: string; preview: ApiTimeOffPreview | null } | null>(null)

  const from = range?.from ? isoOfPicked(range.from) : undefined
  const to = range?.to ? isoOfPicked(range.to) : from
  const doctor = (options ?? []).find((d) => d.id === doctorId) ?? null
  const key = doctor && from && to ? `${doctor.id}|${from}|${to}` : null
  const settled = key !== null && answer?.key === key
  const preview = settled ? answer.preview : null
  const checking = key !== null && !settled

  React.useEffect(() => {
    if (!doctor || !from || !to || !key) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      previewTimeOff(doctor.id, from, to, ctl.signal).then(
        (r) => setAnswer({ key, preview: r.data }),
        (e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return
          setAnswer({ key, preview: null })
        }
      )
    }, 200)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [doctor, from, to, key])

  // The times a booked patient can move to: the doctor's free times, but never a day the time off covers.
  const loadSlots: LoadSlots = React.useCallback(
    async (date, booking, signal) => {
      if (!doctor) return []
      if (from && to && date >= from && date <= to) return []
      return (await getMoveSlots(doctor.id, { date, appointment_id: booking.id }, signal)).data.slots.map((s) => s.start)
    },
    [doctor, from, to]
  )

  const undo = async (id: number) => {
    try {
      await withdrawLeave(id)
      toast.success(t("undone"))
    } catch {
      toast.warning(t("undoFailed"))
    }
    onUndone()
  }

  const save = async () => {
    setTried(true)
    if (!doctor || !from || !to) return
    const err = await flow.start(async (d: AffectedDecisions) => {
      const r = (await createTimeOff({ doctor_id: doctor.id, reason, from, to }, d)).data
      onClose()
      onSaved(doctor.id, r)
      const action = { label: t("undo"), onClick: () => void undo(r.id) }
      if (r.status === "pending") toast.success(t("savedPending"), { description: t("savedPendingText", { doctor: nameOf(doctor), range: dates.dayRange(from, to) }), action })
      else
        toast.success(t("saved"), {
          description: `${t("savedText", { doctor: nameOf(doctor), range: dates.dayRange(from, to), count: r.bookings })} ${tc("availability.thirdParty")}`,
          action,
        })
    })
    if (err) toast.error(t("saveFailed"), { description: writeError(err), retry: () => void save() })
  }

  const overlap = !!preview?.overlap
  return (
    <>
      <ResponsiveDialog
        open={!flow.list}
        onOpenChange={(o) => !o && !flow.busy && onClose()}
        icon="calendar-add"
        title={t("title")}
        description={t("description")}
        secondary={
          <Button variant="outline" onClick={onClose}>
            {tc("actions.cancel")}
          </Button>
        }
        primary={
          <Button onClick={() => void save()} disabled={flow.busy || !doctor}>
            <Icon name="tick-circle" size={20} />
            {t("save")}
          </Button>
        }
      >
        <Field label={t("doctor")} required>
          {(p) => (
            <Select value={doctorId === null ? undefined : String(doctorId)} onValueChange={(v) => setDoctorId(Number(v))}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(options ?? []).map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {nameOf(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("dates")} required error={tried && !from ? t("required") : undefined}>
          {(p) => <DateRangePicker {...p} value={range} onChange={setRange} placeholder={t("datesPlaceholder")} daysLabel={(n) => t("days", { n })} className="w-full" />}
        </Field>
        <Field label={t("reason")}>
          {(p) => (
            <Select value={reason} onValueChange={(v) => setReason(v as ApiTimeOffReason)}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`reasons.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        {from && doctor && (
          <div className="flex flex-col gap-2" aria-live="polite">
            {checking ? (
              <p className="text-xs text-muted-foreground">{t("checking")}</p>
            ) : (
              preview && (
                <p className={cn("flex items-start gap-2.5 rounded-lg p-3 text-xs", overlap ? "bg-warning-soft text-warning-soft-foreground" : "bg-info-soft text-info-soft-foreground")}>
                  <Icon name={overlap ? "warning-2" : "info-circle"} size={18} className="shrink-0" />
                  <span className="flex flex-col gap-1">
                    <span>{overlap ? t("overlap", { doctor: nameOf(doctor) }) : t("booked", { count: preview.bookings })}</span>
                    {!overlap && preview.bookings > 0 && <span className="opacity-80">{tc("availability.thirdParty")}</span>}
                  </span>
                </p>
              )
            )}
            {preview && <p className="text-xs text-muted-foreground">{preview.will_be === "approved" ? t("willBeApproved") : t("willBePending")}</p>}
          </div>
        )}
      </ResponsiveDialog>
      {flow.list && (
        <AffectedBookingsDialog
          list={flow.list}
          candidates={flow.candidates}
          clinic={doctor?.clinic ? (locale === "ar" ? (doctor.clinic.name_ar ?? doctor.clinic.name_en) : doctor.clinic.name_en) : ""}
          title={t("affectedTitle")}
          description={t("affectedText")}
          busy={flow.busy}
          error={flow.error ? writeError(flow.error) : null}
          loadSlots={loadSlots}
          onConfirm={(d) => void flow.confirm(d)}
          onCancel={flow.cancel}
        />
      )}
    </>
  )
}
