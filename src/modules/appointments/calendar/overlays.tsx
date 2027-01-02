"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ApiError,
  callInAppointment,
  cancelAppointment,
  checkInAppointment,
  finishAppointment,
  getAppointment,
  getDoctorSlots,
  noShowAppointment,
  remindAppointment,
  rescheduleAppointment,
  undoAppointment,
  type ApiApptDetail,
  type ApiApptRow,
  type ApiSlots,
  type CancelReason,
  type PaymentMethod,
  type ReminderTemplate,
} from "@/lib/api"
import { can } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { bi } from "@/lib/mock/bi"
import { bareMrn } from "@/lib/mrn"
import dynamic from "next/dynamic"
import { Link } from "@/i18n/navigation"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { patientHref } from "@/modules/patients/href"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, LoadingState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { RadioGroup } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import {
  addMonths,
  hhmm,
  isClosed,
  monthCells,
  type ApptStatus,
} from "../data"
import { STATUS_TONE } from "./agenda"
import { useHomeRefusal } from "../home-text"
import { withNotConnected } from "./notes"
import { toAppt, useCalendarContext, type CalAppt } from "./data"

const HomeDetails = dynamic(() => import("./home-live").then((m) => m.HomeDetails), { ssr: false })
const HomeArrive = dynamic(() => import("./home-live").then((m) => m.HomeArrive), { ssr: false })
const HomeNotHome = dynamic(() => import("./home-live").then((m) => m.HomeNotHome), { ssr: false })
const CompleteHome = dynamic(() => import("./home-complete").then((m) => m.CompleteHome), { ssr: false })

/* ================================================================== context */

export type OverlayKind =
  "details" | "checkIn" | "noShow" | "cancel" | "reschedule" | "sms" | "arrive" | "notHome" | "complete"
type Open = { kind: OverlayKind; id: number }
const Ctx = React.createContext<{ open: (o: Open) => void } | null>(null)

type Detail =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; data: ApiApptDetail }

/** What every dialog needs: the appointment as the API holds it now (details), the row's latest version, and the calendar to update. */
export type Shared = {
  a: CalAppt
  d: ApiApptDetail
  doctorName: string
  clinicName: string
  room: string | null
  name: string
  first: string
  time: string
  when: string
  close: () => void
  go: (k: OverlayKind) => void
  fail: (e: unknown, again: () => void) => void
  after: (row: ApiApptRow, undoable?: boolean) => CalAppt
  undo: (id: number, name: string) => void
  /** Reads the details again, after a step of a home visit. */
  reread: () => void
}

/** Overlays of the Calendar screen: open("details", appointment) from a block, a card or the agenda. Everything they show and do goes through the API. */
export function CalendarOverlays({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<Open | null>(null)
  const [detail, setDetail] = React.useState<Detail>({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)
  const ctx = React.useMemo(() => ({ open: (o: Open) => setState(o) }), [])
  const id = state?.id

  // The details are read when an appointment is opened, and kept while its dialogs follow one another.
  React.useEffect(() => {
    if (id === undefined) return
    const ctl = new AbortController()
    // A re-read of the same appointment keeps showing what it has; another appointment starts from loading.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- back to loading when the request changes
    setDetail((prev) =>
      prev.state === "ready" && prev.data.id === id ? prev : { state: "loading" },
    )
    getAppointment(id, ctl.signal)
      .then((r) => setDetail({ state: "ready", data: r.data }))
      .catch(() => {
        if (!ctl.signal.aborted) setDetail({ state: "error" })
      })
    return () => ctl.abort()
  }, [id, attempt])

  return (
    <Ctx.Provider value={ctx}>
      {children}
      {state && (
        <Overlay
          state={state}
          detail={detail}
          setState={setState}
          retry={() => setAttempt((n) => n + 1)}
        />
      )}
    </Ctx.Provider>
  )
}

export function useCalOverlay() {
  const ctx = React.useContext(Ctx)
  return {
    open: (kind: OverlayKind, a: Pick<CalAppt, "id">) =>
      ctx?.open({ kind, id: a.id }),
  }
}

function Overlay({
  state,
  detail,
  setState,
  retry,
}: {
  state: Open
  detail: Detail
  setState: (s: Open | null) => void
  retry: () => void
}) {
  const locale = useLocale()
  const t = useTranslations("appointments.ov")
  const tl = useTranslations("appointments.list")
  const ts = useTranslations("appointments.status")
  const dates = useDates()
  const { rowById, apply, doctors, rowsState } = useCalendarContext()
  const homeRefusal = useHomeRefusal()

  const close = React.useCallback(
    (o?: boolean) => {
      if (o === false || o === undefined) setState(null)
    },
    [setState],
  )

  // The details of an earlier appointment never show with the one just opened.
  if (detail.state !== "ready" || detail.data.id !== state.id) {
    return (
      <DetailsShell
        open
        onOpenChange={close}
        header={null}
        footer={null}
        body={
          <DetailsState
            detail={detail.state === "error" ? detail : { state: "loading" }}
            retry={retry}
          />
        }
        label={t("details.loading")}
      />
    )
  }
  const d = detail.data
  // The row on the board is newer than the details when a change was just made.
  const live = rowById(state.id)
  const a = live ?? toAppt(d)
  const doc = doctors.find((x) => x.id === a.doctor)
  const name = bi(a.patient.name, locale)
  const doctorName = d.doctor
    ? bi({ en: d.doctor.name_en, ar: d.doctor.name_ar }, locale)
    : ""
  const clinicName = d.clinic
    ? bi({ en: d.clinic.name_en, ar: d.clinic.name_ar }, locale)
    : ""

  const fail = (e: unknown, again: () => void) => {
    const code = e instanceof ApiError ? e.code : "unknown"
    // A physiotherapy session runs in its own module: trying again would not help.
    if (e instanceof ApiError && e.reason === "physio_session") {
      toast.warning(t("errors.physioSession"))
      return
    }
    const home = homeRefusal(e)
    if (home) {
      rowsState.reload()
      retry()
      toast.warning(home)
      return
    }
    const map: Record<string, string> = {
      stale_appointment: t("errors.stale"),
      status_not_allowed: t("errors.status"),
      slot_taken: t("errors.slotTaken"),
      nothing_to_undo: t("errors.nothingToUndo"),
      forbidden: t("errors.forbidden"),
      not_found: t("errors.gone"),
      not_today: t("errors.notToday"),
      not_started: t("errors.notStarted"),
    }
    if (
      code === "stale_appointment" ||
      code === "status_not_allowed" ||
      code === "not_found"
    )
      rowsState.reload()
    // The details are read again too, so the next try starts from the version the API holds now.
    if (code === "stale_appointment" || code === "status_not_allowed") retry()
    toast.error(map[code] ?? t("errors.generic"), { retry: again })
  }

  const undo = (id: number, who: string) => {
    undoAppointment(id)
      .then((r) => {
        const row = apply(r.data)
        toast.success(tl("toast.undone"), {
          description: tl("toast.undoneText", {
            name: who,
            status: ts(row.status),
          }),
        })
      })
      .catch((e) => fail(e, () => undo(id, who)))
  }

  const shared: Shared = {
    a,
    d,
    doctorName,
    clinicName,
    room: doc?.room ?? a.room,
    name,
    first: name.split(" ")[0],
    time: hhmm(a.start),
    when: `${dates.weekdayShort(a.date)} ${dates.dayMonth(a.date)}`,
    close: () => setState(null),
    go: (kind) => setState({ kind, id: state.id }),
    fail,
    after: (row) => apply(row),
    undo,
    reread: retry,
  }

  return (
    <>
      {d.visit ? (
        <>
          <HomeDetails
            s={shared}
            visit={d.visit}
            open={state.kind === "details"}
            onOpenChange={close}
          />
          {state.kind === "arrive" && <HomeArrive s={shared} visit={d.visit} />}
          {state.kind === "notHome" && <HomeNotHome s={shared} />}
          {state.kind === "complete" && (
            <CompleteHome s={shared} visit={d.visit} />
          )}
        </>
      ) : (
        <>
          <DetailsSheet
            s={shared}
            open={state.kind === "details"}
            onOpenChange={close}
          />
          {state.kind === "checkIn" && <CheckInDialog s={shared} />}
          {state.kind === "noShow" && <NoShowDialog s={shared} />}
        </>
      )}
      {state.kind === "cancel" && <CancelDialog s={shared} />}
      {state.kind === "reschedule" && <RescheduleDialog s={shared} />}
      {state.kind === "sms" && <SmsDialog s={shared} />}
    </>
  )
}

/* ================================================================== helpers */

/** Muted key/value list (design: Details 10px radius, 12/16 rows, border between). `flow` is the guide marker. */
export function KV({
  rows,
  flow,
}: {
  rows: [string, React.ReactNode][]
  flow?: string
}) {
  return (
    <dl data-flow={flow} className="flex flex-col divide-y overflow-hidden rounded-lg bg-muted text-xs">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center gap-2 px-3 py-[9px]">
          <dt className="min-w-0 flex-1 text-muted-foreground">{k}</dt>
          <dd className="text-end font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const isOpen = (s: ApptStatus) => s === "booked" || s === "confirmed"


/** "Third-party service, not connected yet" under an SMS control: the choice is kept, nothing is sent (D49). */
export function NotConnected() {
  const tc = useTranslations("common.availability")
  return (
    <span className="block text-xs text-muted-foreground">
      {tc("thirdParty")}
    </span>
  )
}

/** A Yes/No box whose service is not connected: stays on screen and keeps the choice. */
function NotifyBox({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <label className="flex cursor-not-allowed items-start gap-2 text-sm">
      <Checkbox
        className="mt-0.5"
        disabled
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
      />
      <span className="flex flex-col">
        {label}
        <NotConnected />
      </span>
    </label>
  )
}

const timeOf = (iso: string) => iso.slice(11, 16)
const dayOf = (iso: string) => iso.slice(0, 10)

/* ================================================================== details */

function DetailsState({
  detail,
  retry,
}: {
  detail: Detail
  retry: () => void
}) {
  const t = useTranslations("appointments.ov")
  const tc = useTranslations("common.actions")
  if (detail.state === "error") {
    return (
      <EmptyState
        icon="danger"
        title={t("details.error")}
        description={t("details.errorText")}
        actions={<Button onClick={retry}>{tc("tryAgain")}</Button>}
        className="py-10"
      />
    )
  }
  return (
    <LoadingState title={t("details.loading")} className="min-h-40 border-0" />
  )
}

/** The sheet (end, 440) on md+, bottom sheet on mobile: used for the loading and error states and for the details themselves. */
export function DetailsShell({
  open,
  onOpenChange,
  header,
  footer,
  body,
  label,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  header: React.ReactNode
  footer: React.ReactNode
  body: React.ReactNode
  label: string
}) {
  const t = useTranslations("appointments.ov")
  const mobile = useIsMobile()
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader className="text-start">
            <DrawerTitle className="flex flex-col gap-1">
              {header ?? label}
            </DrawerTitle>
            <DrawerDescription className="sr-only">{label}</DrawerDescription>
          </DrawerHeader>
          <div className="overflow-y-auto px-4 pb-2">{body}</div>
          {footer && (
            <div className="flex flex-col gap-2 p-4 *:h-10 *:w-full">
              {footer}
            </div>
          )}
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="end"
        showCloseButton={false}
        className="w-110 gap-5 p-6 sm:max-w-110"
      >
        <div className="flex items-start gap-3">
          <SheetTitle className="flex min-w-0 flex-1 flex-col gap-1">
            {header ?? label}
          </SheetTitle>
          <SheetDescription className="sr-only">{label}</SheetDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("close")}
            onClick={() => onOpenChange(false)}
          >
            <Icon name="close-circle" size={24} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
        {footer && <div className="flex justify-end gap-2">{footer}</div>}
      </SheetContent>
    </Sheet>
  )
}

/**
 * Overlay · Appointment details. Name · MRN · age · VIP, status badge with the live timer, facts, timeline, secondary actions
 * and the next step (Check in / Call in / Finish), all from GET /api/appointments/{id}.
 */
function DetailsSheet({
  s,
  open,
  onOpenChange,
}: {
  s: Shared
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const { a, d } = s
  const locale = useLocale()
  const t = useTranslations("appointments.ov")
  const ts = useTranslations("appointments.status")
  const tl = useTranslations("appointments.list")
  const tc = useTranslations("common.availability")
  const dates = useDates()
  const { clock } = useCalendarContext()
  const [busy, setBusy] = React.useState(false)
  const edit = can("appointments", "edit")
  const mins = a.since !== undefined ? Math.max(0, clock.nowMin - a.since) : 0
  // The API checks a patient in only on the appointment's day and marks a no-show only once it has started.
  const onDay = a.date === clock.today
  const started = a.date < clock.today || (onDay && a.start <= clock.nowMin)
  const facts = d.patient_facts

  const badge =
    a.status === "arrived"
      ? t("details.waiting", { n: mins })
      : a.status === "withDoctor"
        ? t("details.withDoctor", { n: mins })
        : ts(a.status)
  const header = (
    <>
      <span className="text-lg font-semibold">{s.name}</span>
      <span className="text-xs text-muted-foreground">
        {[
          t("details.meta", { mrn: bareMrn(a.patient.mrn), age: facts.age ?? "—" }),
          facts.vip && t("details.vip"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    </>
  )

  const quick = (to: "withDoctor" | "completed") => {
    setBusy(true)
    const call =
      to === "withDoctor"
        ? callInAppointment(a.id, a.version)
        : finishAppointment(a.id, a.version)
    call
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.success(
          to === "withDoctor" ? tl("toast.calledIn") : tl("toast.finished"),
          {
            description:
              to === "withDoctor"
                ? tl("toast.calledInText", {
                    name: s.name,
                    doctor: s.doctorName,
                  })
                : tl("toast.finishedText", {
                    name: s.name,
                    time: s.time,
                    doctor: s.doctorName,
                  }),
            action: {
              label: tl("toast.undo"),
              onClick: () => s.undo(a.id, s.name),
            },
          },
        )
      })
      .catch((e) => s.fail(e, () => quick(to)))
      .finally(() => setBusy(false))
  }

  const next = !edit ? null : isOpen(a.status) ? (
    <Button onClick={() => s.go("checkIn")} disabled={!onDay}>
      <Icon name="tick-circle" size={24} />
      {t("details.checkIn")}
    </Button>
  ) : a.status === "arrived" ? (
    <Button onClick={() => quick("withDoctor")} loading={busy}>
      <Icon name="people" size={24} />
      {t("details.callIn")}
    </Button>
  ) : a.status === "withDoctor" ? (
    <Button onClick={() => quick("completed")} loading={busy}>
      <Icon name="tick-square" size={24} />
      {t("details.finish")}
    </Button>
  ) : a.status === "noShow" || a.status === "cancelled" ? (
    can("appointments", "create") ? (
      <Button asChild>
        <Link
          href={`/appointments/new?patient=${encodeURIComponent(a.patient.mrn)}${a.doctor ? `&doctor=${a.doctor}` : ""}`}
        >
          <Icon name="calendar-add" size={24} />
          {t("details.rebook")}
        </Link>
      </Button>
    ) : null
  ) : null
  const reschedule = edit && (isOpen(a.status) || a.status === "arrived") && (
    <Button
      data-flow="ap-d-reschedule"
      variant="outline"
      onClick={() => s.go("reschedule")}
    >
      <Icon name="calendar-2" size={24} />
      {t("details.reschedule")}
    </Button>
  )

  const who = d.booked_by?.name ?? "—"
  const via =
    d.channel === "online"
      ? "online"
      : d.channel === "phone"
        ? "phone"
        : "desk"
  const bookedOn = d.booked_at ? dates.dayMonth(dayOf(d.booked_at)) : "—"
  const events: {
    icon: IconName
    title: string
    meta: string
    /** The row names a message service that is not connected yet (D49). */
    unconnected?: boolean
  }[] =
    d.timeline.map((e) => {
      const date = dates.dayMonth(dayOf(e.at))
      const time = timeOf(e.at)
      const by = e.by ?? "—"
      switch (e.type) {
        case "booked":
          return {
            icon: "calendar-add",
            title: t("details.ev.booked", { via }),
            meta: t("details.ev.bookedMeta", { date, time, who: by }),
          }
        case "reminder_sent":
          return {
            icon: "sms",
            title: t("details.ev.reminder"),
            meta: t("details.ev.reminderMeta", { date, time }),
            unconnected: true,
          }
        case "confirmed":
          return {
            icon: "tick-circle",
            title: t("details.ev.confirmed"),
            meta: t("details.ev.confirmedMeta", { date, time }),
            unconnected: true,
          }
        case "arrived":
          return {
            icon: "profile-2user",
            title: t("details.ev.arrived"),
            meta: d.checkin?.id_verified
              ? t("details.ev.arrivedMeta", { date, time })
              : t("details.ev.confirmedMeta", { date, time }),
          }
        case "called_in":
          return {
            icon: "people",
            title: t("details.ev.calledIn"),
            meta: e.room
              ? t("details.ev.calledInMeta", { date, time, room: e.room })
              : t("details.ev.confirmedMeta", { date, time }),
          }
        case "finished":
          return {
            icon: "tick-square",
            title: t("details.ev.finished"),
            meta: `${date} · ${time}`,
          }
        case "no_show":
          return {
            icon: "close-circle",
            title: t("details.ev.noShow"),
            meta: `${date} · ${time}`,
          }
        case "cancelled":
          return {
            icon: "close-circle",
            title: t("details.ev.cancelled"),
            meta: `${date} · ${time}`,
          }
        case "rescheduled":
          return {
            icon: "calendar-2",
            title: t("details.ev.rescheduled"),
            meta: t("details.ev.bookedMeta", { date, time, who: by }),
          }
      }
    })

  const plan = d.insurance
    ? [d.insurance.payer, d.insurance.class].filter(Boolean).join(" ")
    : null
  const service = d.service
    ? bi({ en: d.service.name_en, ar: d.service.name_ar }, locale)
    : a.reason
      ? bi(a.reason, locale)
      : "—"
  const range = `${hhmm(a.start)}–${hhmm(a.start + a.duration)}`

  const body = (
    <div className="flex flex-col gap-4">
      <StatusBadge tone={STATUS_TONE[a.status]}>{badge}</StatusBadge>
      {a.status === "confirmed" && <NotConnected />}
      <KV
        rows={[
          [t("details.dateTime"), `${s.when} · ${range}`],
          [t("details.doctor"), s.doctorName],
          [
            t("details.clinicRoom"),
            s.room
              ? t("details.clinicRoomValue", {
                  clinic: s.clinicName,
                  room: s.room,
                })
              : s.clinicName,
          ],
          [
            t("details.service"),
            t("details.serviceValue", { name: service, n: a.duration }),
          ],
          [
            t("details.insurance"),
            plan
              ? t("details.insured", { plan, n: d.copay.amount })
              : t("details.selfPay"),
          ],
          [
            t("details.bookedBy"),
            t("details.bookedByValue", {
              who,
              date: bookedOn,
              via: t(`details.via.${via}`),
            }),
          ],
        ]}
      />
      <span className="text-xs font-medium">{t("details.timeline")}</span>
      <ol className="flex flex-col">
        {events.map((e, i) => (
          <li key={`${e.title}-${i}`} className="flex gap-2.5 py-1.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Icon name={e.icon} size={14} />
            </span>
            <span className="flex min-w-0 flex-col text-xs">
              <span className="font-medium">{e.title}</span>
              <span className="text-muted-foreground">{e.meta}</span>
              {e.unconnected && <NotConnected />}
            </span>
          </li>
        ))}
      </ol>
      {edit && isOpen(a.status) && (!onDay || !started) && (
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {!onDay && <p>{t("errors.notToday")}</p>}
          {!started && <p>{t("errors.notStarted")}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {edit && isOpen(a.status) && (
          <div className="flex flex-col items-start gap-1">
            <Button
              variant="outline"
              size="sm"
              disabled
              title={tc("thirdParty")}
              onClick={() => s.go("sms")}
            >
              <Icon name="sms" size={24} />
              {t("details.sendReminder")}
            </Button>
            <span className="text-xs text-muted-foreground">
              {tc("thirdParty")}
            </span>
          </div>
        )}
        {edit && (isOpen(a.status) || a.status === "arrived") && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => s.go("noShow")}
            disabled={!started}
          >
            <Icon name="close-circle" size={24} />
            {t("details.noShow")}
          </Button>
        )}
        {edit && (isOpen(a.status) || a.status === "arrived") && (
          <Button variant="ghost" size="sm" onClick={() => s.go("cancel")}>
            {t("details.cancelAppt")}
          </Button>
        )}
        {can("patients", "view") && (
          <Button variant="ghost" size="sm" asChild>
            <Link href={patientHref(String(a.patient.id))}>
              {t("details.openFile")}
            </Link>
          </Button>
        )}
      </div>
    </div>
  )

  const footer =
    next || reschedule ? (
      <>
        {reschedule}
        {next}
      </>
    ) : null

  return (
    <DetailsShell
      open={open}
      onOpenChange={onOpenChange}
      header={header}
      footer={footer}
      body={body}
      label={range}
    />
  )
}

/* ================================================================== check in */

function CheckInDialog({ s }: { s: Shared }) {
  const { a, d } = s
  const t = useTranslations("appointments.ov")
  const tl = useTranslations("appointments.list")
  const tf = useTranslations("appointments.new.summary")
  const plan = d.insurance
    ? [d.insurance.payer, d.insurance.class].filter(Boolean).join(" ")
    : null
  const until = d.insurance?.until
    ? `${d.insurance.until.slice(5, 7)}/${d.insurance.until.slice(0, 4)}`
    : ""
  const [checks, setChecks] = React.useState({
    id: true,
    insurance: !!plan,
    contact: false,
  })
  const [pay, setPay] = React.useState<PaymentMethod>("mada")
  const [room, setRoom] = React.useState(s.room ?? "1")
  const [busy, setBusy] = React.useState(false)
  const rooms = Array.from(new Set(["1", "2", "3", "4", "5", room]))

  const confirm = () => {
    setBusy(true)
    checkInAppointment(a.id, a.version, {
      id_verified: checks.id,
      insurance_valid: checks.insurance,
      contact_confirmed: checks.contact,
      payment_method: pay,
      room,
      copay_amount: d.copay.amount,
    })
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.success(tl("toast.checkedIn"), {
          description: t("checkIn.toastText", { name: s.first, room }),
          action: {
            label: tl("toast.undo"),
            onClick: () => s.undo(a.id, s.name),
          },
        })
      })
      .catch((e) => s.fail(e, confirm))
      .finally(() => setBusy(false))
  }
  const check = (k: keyof typeof checks, label: string) => (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox
        checked={checks[k]}
        onCheckedChange={(v) => setChecks((c) => ({ ...c, [k]: v === true }))}
      />
      {label}
    </label>
  )

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && s.close()}
      icon="profile-2user"
      title={t("checkIn.title", { name: s.name })}
      description={t("checkIn.sub", {
        time: s.time,
        doctor: s.doctorName,
        clinic: s.clinicName,
      })}
      secondary={
        <Button variant="outline" onClick={s.close}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ap-ci-confirm" onClick={confirm} loading={busy}>
          {!busy && <Icon name="tick-circle" size={24} />}
          {t("checkIn.confirm")}
        </Button>
      }
    >
      {check("id", t("checkIn.id"))}
      {plan ? (
        check("insurance", t("checkIn.insuranceUntil", { plan, until }))
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("checkIn.noInsurance")}
        </p>
      )}
      {check("contact", t("checkIn.contact"))}
      <KV
        rows={[[t("checkIn.copay"), tf("feeValue", { n: d.copay.amount })]]}
      />
      <RadioGroup
        data-flow="ap-ci-pay"
        value={pay}
        onValueChange={(v) => setPay(v as PaymentMethod)}
        className="gap-2"
        aria-label={t("checkIn.payLabel")}
      >
        {(["mada", "cash", "later"] as const).map((k) => (
          <RadioOption key={k} value={k} title={t(`checkIn.pay.${k}`)} />
        ))}
      </RadioGroup>
      <Field label={t("checkIn.room")}>
        {(p) => (
          <Select value={room} onValueChange={setRoom}>
            <SelectTrigger {...p} data-flow="ap-ci-room" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rooms.map((n) => (
                <SelectItem key={n} value={n}>
                  {t("checkIn.roomValue", { n })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

/* ================================================================== no-show */

function NoShowDialog({ s }: { s: Shared }) {
  const { a, d } = s
  const t = useTranslations("appointments.ov")
  const tl = useTranslations("appointments.list")
  const ta = useTranslations("common.availability")
  const [sms, setSms] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  // The count the API holds is before this one: this no-show is the next.
  const nth = d.patient_facts.no_shows_this_year + 1
  const confirm = () => {
    setBusy(true)
    noShowAppointment(a.id, a.version, sms)
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.info(tl("toast.noShow"), {
          description: withNotConnected(
            t("noShow.toastText", {
              name: s.name,
              time: s.time,
              doctor: s.doctorName,
              sms: sms ? "yes" : "no",
            }),
            sms,
            ta("thirdParty"),
          ),
          action: {
            label: tl("toast.undo"),
            onClick: () => s.undo(a.id, s.name),
          },
        })
      })
      .catch((e) => s.fail(e, confirm))
      .finally(() => setBusy(false))
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && s.close()}
      icon="close-circle"
      tone="destructive"
      title={t("noShow.title", { name: s.name })}
      description={t("noShow.sub", {
        time: s.time,
        doctor: s.doctorName,
        clinic: s.clinicName,
      })}
      width="sm:max-w-115"
      secondary={
        <Button variant="outline" onClick={s.close}>
          {t("keep")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm} loading={busy}>
          {t("noShow.confirm")}
        </Button>
      }
    >
      <p className="flex items-start gap-2.5 rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
        <Icon name="warning-2" size={18} className="shrink-0" />
        {nth <= 1
          ? t("noShow.first", { name: s.first })
          : nth === 2
            ? t("noShow.second", { name: s.first })
            : t("noShow.nth", { name: s.first, n: nth })}
      </p>
      <NotifyBox checked={sms} onChange={setSms} label={t("noShow.rebook")} />
    </ResponsiveDialog>
  )
}

/* ================================================================== cancel */

const CANCEL_REASONS: {
  key: "patient" | "doctor" | "mistake"
  code: CancelReason
}[] = [
  { key: "patient", code: "patient_request" },
  { key: "doctor", code: "doctor_unavailable" },
  { key: "mistake", code: "booked_by_mistake" },
]

function CancelDialog({ s }: { s: Shared }) {
  const { a, d } = s
  const t = useTranslations("appointments.ov")
  const tl = useTranslations("appointments.list")
  const [reason, setReason] = React.useState<"patient" | "doctor" | "mistake">(
    "patient",
  )
  const [sms, setSms] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const confirm = () => {
    setBusy(true)
    cancelAppointment(
      a.id,
      a.version,
      CANCEL_REASONS.find((r) => r.key === reason)!.code,
      sms,
    )
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.info(tl("toast.cancelled"), {
          description: t("cancelAppt.toastText", {
            name: s.name,
            when: `${s.when} · ${s.time}`,
            doctor: s.doctorName,
          }),
          action: {
            label: tl("toast.undo"),
            onClick: () => s.undo(a.id, s.name),
          },
        })
      })
      .catch((e) => s.fail(e, confirm))
      .finally(() => setBusy(false))
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && s.close()}
      icon="close-circle"
      tone="destructive"
      title={t("cancelAppt.title")}
      description={t("cancelAppt.sub")}
      secondary={
        <Button variant="outline" onClick={s.close}>
          {t("keep")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm} loading={busy}>
          {t("cancelAppt.confirm")}
        </Button>
      }
    >
      <KV
        rows={[
          [t("cancelAppt.current"), `${s.when} · ${s.time}`],
          [
            t("cancelAppt.clinic"),
            t("cancelAppt.clinicValue", {
              clinic: s.clinicName,
              doctor: s.doctorName,
            }),
          ],
        ]}
      />
      <RadioGroup
        value={reason}
        onValueChange={(v) => setReason(v as typeof reason)}
        className="gap-2"
        aria-label={t("cancelAppt.reasonLabel")}
      >
        {CANCEL_REASONS.map((r) => (
          <RadioOption
            key={r.key}
            value={r.key}
            title={t(`cancelAppt.reason.${r.key}`)}
          />
        ))}
      </RadioGroup>
      <NotifyBox
        checked={sms}
        onChange={setSms}
        label={
          d.patient_facts.guardian
            ? t("cancelAppt.notifyGuardian")
            : t("cancelAppt.notifyPatient")
        }
      />
    </ResponsiveDialog>
  )
}

/* ================================================================== reschedule */

/** Month picker of the reschedule dialog: past days and Fridays are off. */
function MonthPicker({
  date,
  onPick,
  today,
}: {
  date: string
  onPick: (d: string) => void
  today: string
}) {
  const t = useTranslations("appointments.calendar")
  const dates = useDates()
  const [month, setMonth] = React.useState(date.slice(0, 7))
  const cells = monthCells(`${month}-01`)
  const weekdays = t("weekdays").split(",")
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <span className="flex-1 text-sm font-medium" aria-live="polite">
          {dates.g.monthLong(`${month}-01`)}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("prevMonth")}
          disabled={month <= today.slice(0, 7)}
          onClick={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))}
        >
          <Icon name="arrow-left-1" size={20} />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("nextMonth")}
          onClick={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))}
        >
          <Icon name="arrow-right-1" size={20} />
        </Button>
      </div>
      <div
        data-flow="ap-month"
        role="grid"
        className="grid grid-cols-7 gap-1 text-center text-xs"
      >
        {weekdays.map((w, i) => (
          <span
            key={i}
            role="columnheader"
            className="pb-1 text-muted-foreground"
          >
            {w}
          </span>
        ))}
        {cells.map((d) => {
          const out = !d.startsWith(month)
          const off = d < today || isClosed(d)
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              disabled={off || out}
              aria-selected={d === date}
              aria-current={d === today ? "date" : undefined}
              aria-label={dates.full(d)}
              onClick={() => onPick(d)}
              className={cn(
                "flex h-9 items-center justify-center rounded-lg tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                d === date
                  ? "bg-primary font-medium text-primary-foreground"
                  : d === today
                    ? "border border-primary"
                    : "hover:bg-muted",
                (off || out) &&
                  d !== date &&
                  "text-muted-foreground/60 hover:bg-transparent",
              )}
            >
              {Number(d.slice(8, 10))}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** The doctor's slots of the picked day as the API answers them: only free ones can be picked. */
function SlotPicker({
  label,
  slots,
  value,
  onPick,
  error,
}: {
  label: string
  slots: ApiSlots["data"]["slots"]
  value: number | null
  onPick: (m: number) => void
  error?: string
}) {
  const t = useTranslations("appointments.new.when")
  const to = useTranslations("appointments.ov.reschedule")
  const groups = [
    {
      title: t("morning", { date: label }),
      list: slots.filter((s) => s.minute < 12 * 60),
    },
    { title: t("afternoon"), list: slots.filter((s) => s.minute >= 12 * 60) },
  ].filter((g) => g.list.length)
  return (
    <div
      data-flow="ap-slots"
      className="flex flex-col gap-2"
      role="radiogroup"
      aria-label={label}
      aria-invalid={!!error || undefined}
    >
      {groups.map((g) => (
        <React.Fragment key={g.title}>
          <span className="text-sm font-medium">{g.title}</span>
          <div className="flex flex-wrap gap-2">
            {g.list.map((s) => {
              const off = s.state !== "free"
              const on = value === s.minute
              return (
                <button
                  key={s.minute}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={off}
                  title={
                    s.state === "held"
                      ? t("held")
                      : s.state === "past"
                        ? t("past")
                        : s.state === "taken"
                          ? to("taken")
                          : undefined
                  }
                  onClick={() => onPick(s.minute)}
                  className={cn(
                    "h-8 min-w-14 rounded-md border px-3 text-xs font-medium tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    on
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card hover:bg-muted",
                    off &&
                      "border-border/60 text-muted-foreground/50 hover:bg-card",
                  )}
                >
                  {s.time}
                </button>
              )
            })}
          </div>
        </React.Fragment>
      ))}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

function RescheduleDialog({ s }: { s: Shared }) {
  const { a, d } = s
  const t = useTranslations("appointments.ov")
  const tn = useTranslations("appointments.new.when")
  const tl = useTranslations("appointments.list")
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const dates = useDates()
  const { clock } = useCalendarContext()
  const firstOpen = (() => {
    let day = a.date < clock.today ? clock.today : a.date
    for (let i = 0; i < 14 && (isClosed(day) || day === a.date); i++)
      day = nextDay(day)
    return day
  })()
  const [date, setDate] = React.useState(firstOpen)
  const [time, setTime] = React.useState<number | null>(null)
  const [sms, setSms] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [slots, setSlots] = React.useState<
    | { state: "loading" }
    | { state: "error" }
    | { state: "ready"; data: ApiSlots["data"] }
  >({ state: "loading" })
  const [attempt, setAttempt] = React.useState(0)

  // A move never double-books: the free times come from the API for the picked day, ignoring this appointment.
  React.useEffect(() => {
    const ctl = new AbortController()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- back to loading when the request changes
    setSlots({ state: "loading" })
    getDoctorSlots(a.doctor, date, a.duration, a.id, ctl.signal)
      .then((r) => setSlots({ state: "ready", data: r.data }))
      .catch(() => {
        if (!ctl.signal.aborted) setSlots({ state: "error" })
      })
    return () => ctl.abort()
  }, [a.doctor, a.duration, a.id, date, attempt])

  const confirm = () => {
    setTried(true)
    if (time === null) return
    setBusy(true)
    rescheduleAppointment(a.id, a.version, date, hhmm(time), sms)
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.success(t("reschedule.toast"), {
          description: withNotConnected(
            t("reschedule.toastText", {
              name: s.name,
              from: `${s.when} · ${s.time}`,
              to: `${dates.weekdayShort(date)} ${dates.dayMonth(date)} · ${hhmm(time)}`,
              sms: sms ? "yes" : "no",
            }),
            sms,
            ta("thirdParty"),
          ),
          action: {
            label: tl("toast.undo"),
            onClick: () => s.undo(a.id, s.name),
          },
        })
      })
      .catch((e) => {
        if (e instanceof ApiError && e.code === "slot_taken") {
          setTime(null)
          setAttempt((n) => n + 1)
        }
        s.fail(e, confirm)
      })
      .finally(() => setBusy(false))
  }

  const ready = slots.state === "ready" ? slots.data : null
  const empty =
    ready?.unavailable === "doctor_on_leave"
      ? tn("onLeave", { doctor: s.doctorName })
      : ready?.unavailable === "too_far"
        ? tn("tooFar")
        : ready?.unavailable === "clinic_closed"
          ? isClosed(date)
            ? tn("closed")
            : t("reschedule.closedDay")
          : tn("noSlots", { doctor: s.doctorName })

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && s.close()}
      icon="calendar-2"
      title={t("reschedule.title")}
      description={t("reschedule.sub")}
      width="sm:max-w-150"
      secondary={
        <Button variant="outline" onClick={s.close}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="ap-r-confirm" onClick={confirm} loading={busy}>
          {!busy && <Icon name="tick-circle" size={24} />}
          {t("reschedule.confirm")}
        </Button>
      }
    >
      <KV
        flow="ap-r-current"
        rows={[
          [t("reschedule.current"), `${s.when} · ${s.time}`],
          [
            t("reschedule.clinic"),
            t("cancelAppt.clinicValue", {
              clinic: s.clinicName,
              doctor: s.doctorName,
            }),
          ],
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-[17rem_minmax(0,1fr)]">
        <MonthPicker
          date={date}
          today={clock.today}
          onPick={(day) => {
            setDate(day)
            setTime(null)
          }}
        />
        <div className="flex flex-col gap-3">
          {slots.state === "loading" && (
            <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
              {t("reschedule.loading")}
            </p>
          )}
          {slots.state === "error" && (
            <p className="flex flex-col items-start gap-2 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
              {t("reschedule.loadError")}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {tc("tryAgain")}
              </Button>
            </p>
          )}
          {ready &&
            (ready.slots.length ? (
              <SlotPicker
                label={`${dates.weekdayShort(date)} ${dates.dayMonth(date)}`}
                slots={ready.slots}
                value={time}
                onPick={setTime}
                error={
                  tried && time === null ? t("reschedule.pick") : undefined
                }
              />
            ) : (
              <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                {empty}
              </p>
            ))}
          <NotifyBox
            checked={sms}
            onChange={setSms}
            label={
              d.patient_facts.guardian
                ? t("reschedule.notifyGuardian")
                : t("reschedule.notifyPatient")
            }
          />
        </div>
      </div>
      <span className="sr-only" aria-live="polite">
        {locale && time !== null ? `${dates.full(date)} ${hhmm(time)}` : ""}
      </span>
    </ResponsiveDialog>
  )
}

const nextDay = (day: string) => {
  const x = new Date(`${day}T12:00:00Z`)
  x.setUTCDate(x.getUTCDate() + 1)
  return x.toISOString().slice(0, 10)
}

/* ================================================================== SMS */

function SmsDialog({ s }: { s: Shared }) {
  const { a, d } = s
  const t = useTranslations("appointments.ov.sms")
  const tc = useTranslations("appointments.ov")
  const ta = useTranslations("common.availability")
  const dates = useDates()
  const guardian = d.patient_facts.guardian
  const mobile = d.patient_facts.mobile
  const to: Record<string, string> = {
    patient: mobile ? t("toPatient", { name: s.name, mobile }) : s.name,
    ...(guardian
      ? {
          guardian: guardian.mobile
            ? t("toGuardian", {
                name: guardian.name ?? "",
                mobile: guardian.mobile,
              })
            : (guardian.name ?? ""),
        }
      : {}),
  }
  const [recipient, setRecipient] = React.useState<"patient" | "guardian">(
    guardian ? "guardian" : "patient",
  )
  const [template, setTemplate] = React.useState<ReminderTemplate>("reminder")
  const body = (k: ReminderTemplate) =>
    t(`body.${k}`, {
      name: s.first,
      clinic: s.clinicName,
      doctor: s.doctorName,
      date: `${dates.weekdayShort(a.date)} ${dates.dayMonth(a.date)}`,
      time: s.time,
    })
  const [text, setText] = React.useState(() => body("reminder"))
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const send = () => {
    setTried(true)
    if (!text.trim()) return
    setBusy(true)
    remindAppointment(a.id, [recipient], template, text)
      .then((r) => {
        s.after(r.data)
        s.close()
        toast.success(t("toast"), {
          description: withNotConnected(
            t("toastText", {
              to: to[recipient].split(" · ").slice(0, 2).join(" · "),
              template: t(`templates.${template}`),
            }),
            true,
            ta("thirdParty"),
          ),
        })
      })
      .catch((e) => s.fail(e, send))
      .finally(() => setBusy(false))
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !o && s.close()}
      icon="sms"
      title={t("title")}
      width="sm:max-w-125"
      secondary={
        <Button variant="outline" onClick={s.close}>
          {tc("cancel")}
        </Button>
      }
      primary={
        <Button
          onClick={send}
          loading={busy}
          disabled
          title={ta("thirdParty")}
        >
          {!busy && <Icon name="sms" size={24} />}
          {t("send")}
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("to")}>
          {(p) => (
            <Select
              value={recipient}
              onValueChange={(v) => setRecipient(v as typeof recipient)}
            >
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(to).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("template")}>
          {(p) => (
            <Select
              value={template}
              onValueChange={(v) => {
                setTemplate(v as ReminderTemplate)
                setText(body(v as ReminderTemplate))
              }}
            >
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["reminder", "confirm", "late"] as const).map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`templates.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field
        label={t("message")}
        helper={t("counter", {
          n: text.length,
          sms: Math.max(1, Math.ceil(text.length / 160)),
        })}
        error={tried && !text.trim() ? t("required") : undefined}
      >
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={cn("min-h-27.5")}
        />
      </Field>
      <NotConnected />
    </ResponsiveDialog>
  )
}
