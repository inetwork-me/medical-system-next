"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ReassignBookings, type ReassignChoice } from "@/components/ds/reassign-bookings"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Link } from "@/i18n/navigation"
import {
  ApiError,
  approveLeave,
  createLeave,
  declineLeave,
  getMoveSlots,
  getLeavePreview,
  listDoctors,
  type ApiAwayKind,
  type ApiDoctorRow,
  type ApiLeavePreview,
  type ApiLeaveRequest,
  type ApiLeaveType,
  type ApiWriteResult,
} from "@/lib/api"
import { useAffectedFlow, type LoadSlots } from "./affected-bookings"
import { AffectedBookingsDialog } from "./affected-plan"
import { usePlanOutcome } from "./plan-outcome"
import { DoctorsFrame } from "./frame"
import { doctorHref } from "./href"
import { awayRows } from "./leave-week"
import { useLeaveBoard, useLeaveRights, type LeaveBoardSource } from "./leave-source"
import { loadAll } from "./load-all"
import { useWriteError } from "./schedule-shared"
import { ltr, useDoctorText } from "./text"
import { riyadhToday } from "@/modules/appointments/new/booking-day"

const KIND = {
  leave: "bg-warning-soft text-warning-soft-foreground",
  off: "bg-muted text-muted-foreground",
  training: "bg-info-soft text-info-soft-foreground",
} as const
const DOT = { leave: "bg-warning", off: "bg-muted-foreground", training: "bg-info" } as const

/** The messages name the types in camel case. */
const TYPE_KEY = { annual: "annual", sick: "sick", conference: "conference", training: "training", day_off: "dayOff" } as const satisfies Record<ApiLeaveType, string>
const TYPES: ApiLeaveType[] = ["annual", "sick", "conference", "training", "day_off"]
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** The name in the page language. */
function useName() {
  const locale = useLocale()
  return (n: { name_en: string; name_ar: string }) => (locale === "ar" ? n.name_ar || n.name_en : n.name_en)
}

/** "short" form of a name for the compact rows: without the title. */
const shortOf = (name: string) => name.replace(/^(Dr\.?|Prof\.?|د\.|الدكتور|الدكتورة)\s+/i, "")

function useRange() {
  const { dates } = useDoctorText()
  return (l: { from: string; to: string }) => (l.from === l.to ? dates.short(l.from) : dates.dayRange(l.from, l.to).replace(" – ", "–"))
}

/** Compact grid heads (design): one letter in English, three in Arabic. Sun to Thu. */
const EN_DAY = ["S", "M", "T", "W", "T"]
const AR_DAY = ["أحد", "اثن", "ثلا", "أرب", "خمي"]

/**
 * Doctors · Leave & cover on the real session. Two requests fill the page: the requests waiting for approval and the week's
 * approved leave. Decline and Review need doctors approve; Add leave needs doctors create (the API checks both).
 */
export function LiveLeaveBoard() {
  const t = useTranslations("doctors.leaveBoard")
  const tl = useTranslations("doctors.leave")
  const tr = useTranslations("common.actions")("tryAgain")
  const { dates, locale } = useDoctorText()
  const name = useName()
  const range = useRange()
  const src = useLeaveBoard()
  const { canRequest, canApprove } = useLeaveRights()
  const [reviewing, setReviewing] = React.useState<ApiLeaveRequest | null>(null)
  const [adding, setAdding] = React.useState(false)
  const [outcome, setOutcome] = React.useState<Outcome | null>(null)
  const [busy, setBusy] = React.useState<number | null>(null)
  const rows = React.useMemo(() => awayRows(src.away, src.week), [src.away, src.week])
  const first = src.week[0]
  const last = src.week[src.week.length - 1]
  const cellLabel = (k: ApiAwayKind) => t(`legend.${k}`)

  const undo = async (l: ApiLeaveRequest) => {
    try {
      await declineLeave(l.id, true)
      src.reload()
    } catch {
      toast.error(t("undoFailed"), { description: t("loadFailedText"), retry: () => void undo(l) })
    }
  }

  const decline = async (l: ApiLeaveRequest) => {
    setBusy(l.id)
    try {
      await declineLeave(l.id)
      src.drop(l.id)
      toast.info(t("declined"), {
        description: t("declinedText", { name: shortOf(name(l.doctor)) }),
        action: { label: t("undo"), onClick: () => void undo(l) },
      })
      src.reload()
    } catch {
      toast.error(t("declineFailed"), { description: t("loadFailedText"), retry: () => void decline(l) })
    }
    setBusy(null)
  }

  return (
    <DoctorsFrame>
      <Widget title={t("waiting")} description={t("waitingText", { n: src.pendingTotal })} className="gap-4 p-4 md:p-5">
        {src.state === "loading" ? (
          <div className="flex flex-col gap-3" aria-busy="true">
            {Array.from({ length: 2 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : src.state === "error" ? (
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-8"
            actions={
              <Button variant="outline" onClick={src.reload}>
                {tr}
              </Button>
            }
          />
        ) : src.pending.length === 0 ? (
          <EmptyState icon="calendar-tick" title={t("none")} className="py-8" />
        ) : (
          <ul className="flex flex-col gap-3">
            {src.pending.map((l) => {
              const moving = l.move === "cover" && !!l.cover
              return (
                <li key={l.id} className="@container/req rounded-xl border p-4">
                  <div className="flex flex-col gap-3 @2xl/req:flex-row @2xl/req:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar>
                        <AvatarFallback>{l.doctor.initials}</AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-col">
                        <Link href={doctorHref(String(l.doctor.id))} className="rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                          {name(l.doctor)}
                        </Link>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {ltr(t("line", { type: tl(`type.${TYPE_KEY[l.type]}`), dates: range(l), days: l.days }))}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col text-xs @2xl/req:w-56">
                      <span className="font-medium">
                        {moving && l.cover ? t("cover", { name: name(l.cover) }) : l.move === "spread" ? t("cover", { name: t("spread") }) : t("noCoverLive")}
                      </span>
                      <span className="text-warning-soft-foreground tabular-nums">
                        {moving || l.move === "spread" ? t("toMove", { n: l.bookings_count }) : t("toDecide", { n: l.bookings_count })}
                      </span>
                    </div>
                    {canApprove && (
                      <div className="grid grid-cols-2 gap-2 @2xl/req:flex">
                        <Button variant="outline" disabled={busy === l.id} onClick={() => void decline(l)}>
                          {t("decline")}
                        </Button>
                        <Button onClick={() => setReviewing(l)}>{t("review")}</Button>
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Widget>

      <Widget
        title={t("away")}
        description={ltr(dates.dayRange(first, last).replace(" – ", "–"))}
        className="gap-4 p-4 md:p-5"
        action={
          canRequest ? (
            <Button variant="ghost" size="sm" className="-me-2 shrink-0" onClick={() => setAdding(true)}>
              <Icon name="add" size={16} />
              {t("addLeave")}
            </Button>
          ) : undefined
        }
      >
        <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-label={t("away")}>
          {(Object.keys(KIND) as ApiAwayKind[]).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", DOT[k])} />
              {cellLabel(k)}
            </li>
          ))}
        </ul>
        {src.state === "loading" ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        ) : src.state === "error" ? (
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-6"
            actions={
              <Button variant="outline" onClick={src.reload}>
                {tr}
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">{t("noneAway")}</p>
        ) : (
          <table className="w-full table-fixed border-separate border-spacing-x-1.5 border-spacing-y-1.5 text-sm @lg/widget:border-spacing-x-1.5">
            <thead>
              <tr>
                <th scope="col" className="w-26 @xl/widget:w-56">
                  <span className="sr-only">{t("away")}</span>
                </th>
                {src.week.map((day, i) => {
                  const today = day === src.today
                  return (
                    <th
                      key={day}
                      scope="col"
                      className={cn("pb-1 text-center text-xs font-normal tabular-nums", today ? "font-medium text-primary" : "text-muted-foreground")}
                      aria-label={dates.weekday(day)}
                    >
                      <span className="hidden @xl/widget:inline">
                        {dates.weekdayShort(day)} {Number(day.slice(8))}
                      </span>
                      <span className="@xl/widget:hidden">{(locale === "ar" ? AR_DAY : EN_DAY)[i]}</span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, doctor, cells }) => (
                <tr key={id}>
                  <th scope="row" className="pe-2 text-start font-normal">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar size="sm" className="hidden @xl/widget:flex">
                        <AvatarFallback>{doctor.initials}</AvatarFallback>
                      </Avatar>
                      <Link href={doctorHref(String(doctor.id))} className="truncate rounded-sm text-xs font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 @xl/widget:text-sm @xl/widget:font-normal">
                        <span className="hidden @xl/widget:inline">{name(doctor)}</span>
                        <span className="@xl/widget:hidden">{shortOf(name(doctor))}</span>
                      </Link>
                    </div>
                  </th>
                  {cells.map((k, i) => (
                    <td key={src.week[i]} className="p-0">
                      <div className={cn("flex h-8 items-center justify-center rounded-md text-xs", k ? KIND[k] : "border bg-card")} title={k ? cellLabel(k) : undefined}>
                        {k && <span className="hidden @xl/widget:inline">{cellLabel(k)}</span>}
                        {k && <span className="sr-only @xl/widget:hidden">{cellLabel(k)}</span>}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Widget>

      {reviewing && <LiveReviewDialog leave={reviewing} src={src} onOpenChange={(o) => !o && setReviewing(null)} onOutcome={setOutcome} />}
      {adding && <LiveRequestDialog src={src} onOpenChange={setAdding} onOutcome={setOutcome} />}
      {outcome && <PlanOutcome key={outcome.key} outcome={outcome} reload={src.reload} onDone={() => setOutcome(null)} />}
    </DoctorsFrame>
  )
}

/** What a plan for a long list did, kept above the dialogs so it stays open after they close. */
export type Outcome = { key: number; doctorId: number; result: ApiWriteResult }

export function PlanOutcome({ outcome, reload, onDone }: { outcome: Outcome; reload: () => void; onDone: () => void }) {
  const refresh = React.useCallback(async () => reload(), [reload])
  const { report, node } = usePlanOutcome(String(outcome.doctorId), refresh)
  const reported = React.useRef(false)
  React.useEffect(() => {
    if (reported.current) return
    reported.current = true
    const r = outcome.result
    if (!r.plan_run && !(r.unplaced && r.unplaced.total > 0)) onDone()
    else report(r)
  }, [outcome, report, onDone])
  return node
}

/** The free times a booking can move to on a day (the slots engine through the doctor's move-slots call). */
function useMoveSlots(doctorId: number): LoadSlots {
  return React.useCallback(async (date, booking, signal) => (await getMoveSlots(doctorId, { date, appointment_id: booking.id }, signal)).data.slots.map((s) => s.start), [doctorId])
}

/**
 * Overlay · Review leave (desktop dialog, mobile sheet): Doctor · Leave · Balance after · Cover, an info note, and a note to the doctor.
 * Approve saves the leave with the note; a failed approve keeps the dialog open. Moving the bookings is not connected yet (D49).
 */
function LiveReviewDialog({ leave: l, src, onOpenChange, onOutcome }: { leave: ApiLeaveRequest; src: LeaveBoardSource; onOpenChange: (o: boolean) => void; onOutcome: (o: Outcome) => void }) {
  const t = useTranslations("doctors.review")
  const tl = useTranslations("doctors.leave")
  const na = useTranslations("common.availability")
  const name = useName()
  const range = useRange()
  const [note, setNote] = React.useState("")
  const flow = useAffectedFlow()
  const writeError = useWriteError()
  const loadSlots = useMoveSlots(l.doctor.id)

  const cover = l.cover ? name(l.cover) : ""
  const moving = l.move !== "cancel"
  const coverShort = l.move === "spread" ? "" : cover ? shortOf(cover) : ""
  const clinic = l.doctor.clinic ? name(l.doctor.clinic) : ""
  const coverValue =
    l.move === "spread" ? t("spread") : !cover ? t("noCover") : l.cover_busy_days > 0 ? t("busy", { name: cover, n: l.cover_busy_days }) : t("free", { name: cover, n: l.days })
  const rows: [string, string][] = [
    [t("doctor"), t("doctorValue", { name: name(l.doctor), clinic })],
    [t("leave"), t("leaveValue", { type: t(`type.${TYPE_KEY[l.type]}`), dates: range(l), days: l.days })],
    [t("balance"), l.balance_after !== null ? tl("left", { n: l.balance_after }) : t("notCounted")],
    [t("cover"), coverValue],
  ]

  // The bookings inside the leave are kept or moved before it is approved (D27, D57): the API answers with the list first.
  const approve = async () => {
    const err = await flow.start(async (d) => {
      const done = await approveLeave(l.id, note, d)
      onOutcome({ key: Date.now(), doctorId: l.doctor.id, result: done.data })
      src.drop(l.id)
      onOpenChange(false)
      toast.success(t("approved"))
      src.reload()
    })
    // The dialog stays open with what was typed.
    if (err) toast.error(t("approveFailed"), { description: writeError(err), retry: () => void approve() })
  }
  const busy = flow.busy

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="calendar-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button disabled={busy} onClick={() => void approve()}>
          {t("approve")}
        </Button>
      }
    >
      <dl className="flex flex-col divide-y">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3 py-3 first:pt-0">
            <dt className="w-28 shrink-0 text-xs text-muted-foreground">{k}</dt>
            <dd className="min-w-0 flex-1 text-sm">{ltr(v)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1.5">
        <p className="flex items-start gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
          <Icon name="info-circle" size={16} className="mt-px shrink-0" />
          <span>{moving ? t("info", { n: l.bookings_count, cover: coverShort || t("spreadShort") }) : t("infoDecide", { n: l.bookings_count })}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {t("moveLabel")}: {na("notAvailable")}
        </p>
        <p className="text-xs text-muted-foreground">{na("thirdParty")}</p>
      </div>
      <Field label={t("note")}>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePh")} rows={3} maxLength={500} />
      </Field>
      {flow.list && (
        <AffectedBookingsDialog
          list={flow.list}
          candidates={flow.candidates}
          clinic={clinic}
          title={t("affectedTitle")}
          description={t("affectedText")}
          busy={flow.busy}
          error={flow.error ? writeError(flow.error) : null}
          loadSlots={loadSlots}
          onConfirm={(d) => void flow.confirm(d)}
          onCancel={flow.cancel}
        />
      )}
    </ResponsiveDialog>
  )
}

/**
 * Overlay · Request leave (desktop dialog, mobile sheet) with the Doctor select first: Type; From and Until; a warning with the booked
 * visits and the annual days left; the Move bookings block; text patients. Choosing a cover doctor is not connected yet, so the block
 * says so (D49). A person who may approve saves the leave approved (D93), so the toast says which it was.
 */
export function LiveRequestDialog({
  src,
  onOpenChange,
  onOutcome,
  doctor: fixed,
}: {
  src: Pick<LeaveBoardSource, "reload">
  onOpenChange: (o: boolean) => void
  onOutcome: (o: Outcome) => void
  /** Fixes the Doctor select to this doctor, whose name the caller already has (the Leave card of a doctor's page): no list is read. */
  doctor?: Pick<ApiDoctorRow, "id" | "name_en" | "name_ar" | "clinic">
}) {
  const t = useTranslations("doctors.request")
  const tr = useTranslations("doctors.review")
  const tl = useTranslations("doctors.leave")
  const tc = useTranslations("doctors.col")
  const na = useTranslations("common.availability")
  const tre = useTranslations("common.reassign")
  const name = useName()
  const { dates } = useDoctorText()
  const { ownOnly } = useLeaveRights()
  const [doctors, setDoctors] = React.useState<Pick<ApiDoctorRow, "id" | "name_en" | "name_ar" | "clinic">[] | null>(fixed ? [fixed] : null)
  const [who, setWho] = React.useState(fixed ? String(fixed.id) : "")
  const [type, setType] = React.useState<ApiLeaveType>("annual")
  const [from, setFrom] = React.useState<Date | undefined>()
  const [to, setTo] = React.useState<Date | undefined>()
  const [text, setText] = React.useState(true)
  const [choice, setChoice] = React.useState<ReassignChoice>("cancel")
  const [tried, setTried] = React.useState(false)
  const flow = useAffectedFlow()
  const writeError = useWriteError()
  const [overlapKey, setOverlapKey] = React.useState("")
  const [loaded, setLoaded] = React.useState<{ key: string; data: ApiLeavePreview } | null>(null)

  React.useEffect(() => {
    if (fixed) return
    const ctl = new AbortController()
    // Every doctor, therapist (PHY-03) and nurse (HOM-06) of the branch, not the first page: a large clinic must still find its doctor (D94).
    Promise.all((["doctor", "therapist", "nurse"] as const).map((staffRole) => loadAll((n) => listDoctors({ search: "", clinicId: null, staffRole }, n, 100, ctl.signal))))
      .then((lists) => {
        const all = lists.flat()
        // A doctor who may only request for themselves sees their own row and nothing else (D94).
        const rows = ownOnly ? all.filter((d) => d.mine) : all
        setDoctors(rows)
        setWho((w) => w || String(rows[0]?.id ?? ""))
      })
      .catch(() => {
        if (!ctl.signal.aborted) setDoctors([])
      })
    return () => ctl.abort()
  }, [ownOnly, fixed])

  const doctor = doctors?.find((d) => String(d.id) === who)
  const today = riyadhToday()
  const a = from ? isoOf(from) : ""
  const z = to ? isoOf(to) : ""
  const ready = !!a && !!z && z >= a

  // What the dialog shows for this doctor and these days; an answer for other days or another doctor is never shown.
  const key = doctor && ready ? `${doctor.id}|${a}|${z}` : ""
  React.useEffect(() => {
    if (!key || !doctor) return
    const ctl = new AbortController()
    getLeavePreview(doctor.id, a, z, ctl.signal)
      .then((r) => setLoaded({ key, data: r.data }))
      .catch(() => undefined)
    return () => ctl.abort()
  }, [key, doctor, a, z])
  const preview = loaded && loaded.key === key ? loaded.data : null
  const overlap = !!key && overlapKey === key

  const fromErr = tried && !a ? t("required") : a && a < today ? t("past") : overlap ? t("overlap") : undefined
  const toErr = tried && !z ? t("required") : a && z && z < a ? t("order") : undefined
  const left = preview?.annual_days_left ?? 0
  const clinic = doctor?.clinic ? name(doctor.clinic) : ""
  const moveNeedsCover = choice === "doctor"

  const send = async () => {
    setTried(true)
    if (!doctor || !ready || a < today || moveNeedsCover) return
    // Leave saved approved (a person who may approve) lists the bookings inside it first (D27, D57).
    const err = await flow.start(async (d) => {
      const done = await createLeave({ doctor_id: doctor.id, type, from: a, to: z, move: choice === "spread" ? "spread" : "cancel", text_patients: text }, d)
      onOpenChange(false)
      onOutcome({ key: Date.now(), doctorId: doctor.id, result: done.data })
      if (done.data.status === "approved") toast.success(tr("approved"))
      else {
        const range = a === z ? dates.dayMonth(a) : dates.dayRange(a, z).replace(" – ", "–").replace(/ \d{4}$/, "")
        toast.success(t("sent"), { description: ltr(t("sentText", { dates: range })) })
      }
      src.reload()
    })
    if (err) {
      if (err instanceof ApiError && err.status === 422 && err.fieldErrors?.from) setOverlapKey(key)
      else toast.error(t("sendFailed"), { description: t("sendFailedText"), retry: () => void send() })
    }
  }
  const busy = flow.busy
  const loadSlots = useMoveSlots(doctor?.id ?? 0)

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: doctor ? name(doctor) : "" })}
      description={t("sub")}
      icon="calendar-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button disabled={busy || !doctor} onClick={() => void send()}>
          {t("send")}
        </Button>
      }
    >
      <Field label={tc("doctor")}>
        {(p) =>
          ownOnly || fixed ? (
            <Select value={who} onValueChange={setWho} disabled>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(doctors ?? []).map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {name(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Combobox
              {...p}
              options={(doctors ?? []).map((x) => ({ value: String(x.id), label: name(x) }))}
              value={who}
              onChange={setWho}
              placeholder={t("doctorPick")}
              searchPlaceholder={t("doctorSearch")}
              emptyText={t("doctorEmpty")}
            />
          )
        }
      </Field>
      <Field label={t("type")}>
        {(p) => (
          <Select value={type} onValueChange={(v) => setType(v as ApiLeaveType)}>
            <SelectTrigger {...p} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((k) => (
                <SelectItem key={k} value={k}>
                  {tl(`type.${TYPE_KEY[k]}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("from")} required error={fromErr}>
          {(p) => <DatePicker {...p} value={from} onChange={setFrom} placeholder="dd/mm/yyyy" />}
        </Field>
        <Field label={t("until")} required error={toErr}>
          {(p) => <DatePicker {...p} value={to} onChange={setTo} placeholder="dd/mm/yyyy" />}
        </Field>
      </div>
      {ready && preview && (
        <p className="flex items-start gap-2.5 rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground">
          <Icon name="info-circle" size={16} className="mt-px shrink-0" />
          <span>
            {t("warn", { n: preview.bookings_count, left })}
            {type === "annual" && preview.working_days > left && <> {t("over", { days: preview.working_days, left })}</>}
          </span>
        </p>
      )}
      {ready && preview && (
        <div className="flex flex-col gap-1.5">
          <ReassignBookings
            target="doctor"
            count={preview.bookings_count}
            department={{ name: clinic, short: clinic }}
            leave
            value={choice}
            onValueChange={setChoice}
            onPick={() => undefined}
            candidates={[]}
          />
          <p className="text-xs text-muted-foreground">
            {tre("doctor.titleLeave")}: {na("notAvailable")}
          </p>
          {moveNeedsCover && tried && <p className="text-xs text-destructive">{t("needCover")}</p>}
        </div>
      )}
      <div className="flex flex-col gap-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={text} onCheckedChange={(v) => setText(v === true)} />
          {t("notify")}
        </label>
        <span className="ps-6 text-xs text-muted-foreground">{na("thirdParty")}</span>
      </div>
      {flow.list && (
        <AffectedBookingsDialog
          list={flow.list}
          candidates={flow.candidates}
          clinic={clinic}
          title={tr("affectedTitle")}
          description={tr("affectedText")}
          busy={flow.busy}
          error={flow.error ? writeError(flow.error) : null}
          loadSlots={loadSlots}
          onConfirm={(d) => void flow.confirm(d)}
          onCancel={flow.cancel}
        />
      )}
    </ResponsiveDialog>
  )
}
