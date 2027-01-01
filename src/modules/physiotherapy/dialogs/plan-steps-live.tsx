"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import {
  bookPhysioSessions,
  clearPhysioRedFlag,
  dischargePhysioPlan,
  getPhysioNextTimes,
  pausePhysioPlan,
  type ApiPhysioDischargeReason,
  type ApiPhysioFreeDay,
  type ApiPhysioNextTimes,
  type ApiPhysioPauseAction,
  type ApiPhysioPlanFrame,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useApiName, useWhen } from "../plan/frame-live"
import { Notice } from "../parts"
import { WhenFields, nowHere, pastMoment } from "../when-fields"
import { refusalOf, useStepError } from "./step-error"

export type PlanStepProps = {
  plan: ApiPhysioPlanFrame
  onOpenChange: (open: boolean) => void
  /** The frame after the step. */
  onDone: (plan: ApiPhysioPlanFrame) => void
  /** The plan is not what the page showed: read it again. */
  onChanged: () => void
}

/** The API books at most this many sessions at once. */
const MOST = 20
/** A session takes this long: two rows of the same therapist can't be closer. */
const SLOT = 45
const NONE = "none"
const minuteOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))
type Slot = { date: string; start: string }
const EMPTY: Slot = { date: "", start: "" }

const clashes = (time: string, date: string, others: Slot[]) => others.some((o) => o.date === date && o.start && Math.abs(minuteOf(o.start) - minuteOf(time)) < SLOT)
const freeOf = (days: ApiPhysioFreeDay[], date: string, others: Slot[]) => (days.find((d) => d.date === date)?.times ?? []).filter((x) => !clashes(x, date, others))

/** The proposed and the free times of the therapist who leads the plan. Read when `on`. */
function useNextTimes(no: string, on = true) {
  const [got, setGot] = React.useState<ApiPhysioNextTimes | "failed" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    getPhysioNextTimes(no, ctl.signal).then(
      ({ data }) => setGot(data),
      () => {
        if (!ctl.signal.aborted) setGot("failed")
      }
    )
    return () => ctl.abort()
  }, [no, on, attempt])
  const again = () => {
    setGot(null)
    setAttempt((n) => n + 1)
  }
  return { got, again }
}

function useCloser({ onOpenChange, onChanged }: PlanStepProps) {
  return () => {
    onOpenChange(false)
    onChanged()
  }
}

/** Day and time of one booking, out of the free times. `none` offers a row without a booking. */
function SlotFields({ value, days, others, none, label, onChange }: { value: Slot; days: ApiPhysioFreeDay[]; others: Slot[]; none?: string; label: string; onChange: (v: Slot) => void }) {
  const t = useTranslations("physiotherapy.rebook")
  const dates = useDates()
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
      <Select
        value={value.date || (none ? NONE : "")}
        onValueChange={(v) => {
          // The next day whose free times are all taken by other rows still opens, with no time picked.
          onChange(v === NONE ? EMPTY : { date: v, start: freeOf(days, v, others)[0] ?? "" })
        }}
      >
        <SelectTrigger className="w-full" aria-label={`${label} · ${t("day")}`}>
          <SelectValue placeholder={t("day")} />
        </SelectTrigger>
        <SelectContent>
          {none && <SelectItem value={NONE}>{none}</SelectItem>}
          {days.map((d) => (
            <SelectItem key={d.date} value={d.date}>
              {`${dates.weekdayLong(d.date)} ${dates.dayMonth(d.date)}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={value.start} onValueChange={(start) => onChange({ ...value, start })} disabled={!value.date}>
        <SelectTrigger className="w-full" aria-label={`${label} · ${t("time")}`}>
          <SelectValue placeholder={t("time")} />
        </SelectTrigger>
        <SelectContent>
          {freeOf(days, value.date, others).map((x) => (
            <SelectItem key={x} value={x}>
              <bdi dir="ltr">{x}</bdi>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function TimesLoading() {
  const t = useTranslations("physiotherapy.rebook")
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-14 w-full" />
    </div>
  )
}

function TimesFailed({ again }: { again: () => void }) {
  const t = useTranslations("physiotherapy.today")
  const tcm = useTranslations("common")
  return (
    <EmptyState
      icon="danger"
      title={t("loadFailed")}
      className="py-8"
      actions={
        <Button variant="outline" size="sm" onClick={again}>
          {tcm("actions.tryAgain")}
        </Button>
      }
    />
  )
}

/**
 * The session number that each row gets, as the server gives them out: the booked rows by time, first the numbers of the missed and cancelled sessions,
 * then the next ones. Rows left without a booking take the numbers that remain.
 */
function sessionNumbers(p: PlanStepProps["plan"], rows: Slot[]) {
  const free = p.sessions.filter((s) => s.status === "missed" || s.status === "cancelled").map((s) => s.n).sort((a, b) => a - b)
  const last = Math.max(0, ...p.sessions.map((s) => s.n))
  const key = (r: Slot) => (r.date ? `${r.date} ${r.start}` : "~")
  const order = rows.map((_, i) => i).sort((a, b) => (key(rows[a]) < key(rows[b]) ? -1 : key(rows[a]) > key(rows[b]) ? 1 : a - b))
  const numbers: number[] = []
  order.forEach((row, k) => (numbers[row] = free[k] ?? last + 1 + k - free.length))
  return numbers
}

/** Overlay · Book the next sessions: a proposed time for every session that is left. Each can be changed or left out; past the approval a row says so and can still be booked. */
export function BookSessionsLive(props: PlanStepProps) {
  const { plan: p, onOpenChange, onDone } = props
  const t = useTranslations("physiotherapy.book")
  const tr = useTranslations("physiotherapy.rebook")
  const tm = useTranslations("physiotherapy.missed")
  const tf = useTranslations("physiotherapy.planSteps.refused")
  const tcm = useTranslations("common")
  const name = useApiName()
  const failed = useStepError()
  const closeChanged = useCloser(props)
  const { got, again } = useNextTimes(p.no)
  const [edited, setEdited] = React.useState<{ of: ApiPhysioNextTimes; rows: Slot[] } | null>(null)
  const [saving, setSaving] = React.useState(false)
  const free = got && got !== "failed" ? got : null
  const rows = edited && edited.of === free ? edited.rows : (free?.times.slice(0, MOST).map((x) => ({ date: x.date ?? "", start: x.start ?? "" })) ?? [])
  const booked = rows.filter((r) => r.date && r.start)
  const numbers = sessionNumbers(p, rows)
  // The first session that is over the approval: a row counts only the booked rows before it.
  const firstOver = free ? free.times.findIndex((x) => x.over) : -1
  const over = (i: number) => firstOver >= 0 && !!rows[i].date && rows.slice(0, i).filter((r) => r.date).length >= firstOver
  const half = rows.some((r) => r.date && !r.start)
  const ok = booked.length > 0 && !half && !saving
  const set = (i: number, v: Slot) => free && setEdited({ of: free, rows: rows.map((r, j) => (j === i ? v : r)) })

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data, booked: n } = await bookPhysioSessions(p.no, booked)
      onOpenChange(false)
      onDone(data)
      toast.success(t("done"), { description: t("doneText", { n }) })
    } catch (e) {
      setSaving(false)
      if (refusalOf(e) === "slot_taken") {
        toast.warning(tm("slotTaken"))
        again()
        return
      }
      failed(e, { again: () => void save(), changed: closeChanged })
    }
  }

  const nothing = free && (free.paused || free.left === 0 || free.days.length === 0)
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{[p.no, name(p.patient), free?.therapist && name(free.therapist)].filter(Boolean).join(" · ")}</bdi>}
      icon="calendar-add"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {t("confirm", { n: booked.length })}
        </Button>
      }
    >
      {got === null && <TimesLoading />}
      {got === "failed" && <TimesFailed again={again} />}
      {nothing && (
        <EmptyState
          icon="calendar-remove"
          title={free.paused ? tf("plan_paused") : free.left === 0 ? t("full") : free.therapist === null ? t("noTherapist") : tr("none")}
          description={free.paused || free.left === 0 || free.therapist === null ? undefined : tr("noneText")}
          className="py-8"
        />
      )}
      {free && !nothing && (
        <ul className="flex flex-col">
          {rows.map((r, i) => {
            const label = t("row", { n: numbers[i] })
            return (
              <li key={i} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  {label}
                  {over(i) && <StatusBadge tone="warning">{t("over")}</StatusBadge>}
                </span>
                <SlotFields value={r} days={free.days} others={rows.filter((_, j) => j !== i)} none={t("skip")} label={label} onChange={(v) => set(i, v)} />
              </li>
            )
          })}
        </ul>
      )}
    </ResponsiveDialog>
  )
}

const ACTIONS: ApiPhysioPauseAction[] = ["keep", "move", "cancel"]

/** Overlay · Pause plan: one line why, and what happens to each booking of the next 7 days. While it is paused nothing new can be booked. */
export function PausePlanLive(props: PlanStepProps) {
  const { plan: p, onOpenChange, onDone } = props
  const t = useTranslations("physiotherapy.pause")
  const tp = useTranslations("physiotherapy.plan")
  const tm = useTranslations("physiotherapy.missed")
  const tcm = useTranslations("common")
  const when = useWhen()
  const failed = useStepError()
  const closeChanged = useCloser(props)
  const soon = p.sessions.filter((s) => s.soon && s.status === "upcoming")
  const [reason, setReason] = React.useState("")
  const [choice, setChoice] = React.useState<Record<number, { action: ApiPhysioPauseAction } & Slot>>({})
  const [saving, setSaving] = React.useState(false)
  const choiceOf = (n: number) => choice[n] ?? { action: "keep" as const, ...EMPTY }
  const moves = soon.some((s) => choiceOf(s.n).action === "move")
  // The free times are read only when a booking is moved.
  const { got, again } = useNextTimes(p.no, moves)
  const days = got && got !== "failed" ? got.days : null
  const ok = !!reason.trim() && soon.every((s) => choiceOf(s.n).action !== "move" || (choiceOf(s.n).date && choiceOf(s.n).start)) && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const bookings = soon.map((s) => {
        const c = choiceOf(s.n)
        return c.action === "move" ? { n: s.n, action: c.action, date: c.date, start: c.start } : { n: s.n, action: c.action }
      })
      const { data } = await pausePhysioPlan(p.no, { reason: reason.trim(), bookings })
      onOpenChange(false)
      onDone(data)
      toast.success(tp("pausedToast"), { description: tp("pausedToastText") })
    } catch (e) {
      setSaving(false)
      if (refusalOf(e) === "slot_taken") {
        toast.warning(tm("slotTaken"))
        setChoice((all) => Object.fromEntries(Object.entries(all).map(([n, c]) => [n, c.action === "move" ? { action: c.action, ...EMPTY } : c])))
        again()
        return
      }
      failed(e, { again: () => void save(), changed: closeChanged })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={tp("pause")}
      description={<bdi>{p.no}</bdi>}
      icon="pause-circle"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {tp("pause")}
        </Button>
      }
    >
      <Field label={t("reason")} required>
        {(f) => <Input {...f} value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      {soon.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium text-foreground">{t("bookings")}</p>
          {got === "failed" && moves && <TimesFailed again={again} />}
          <ul className="flex flex-col">
            {soon.map((s) => {
              const c = choiceOf(s.n)
              const label = tp("sessionN", { n: s.n })
              return (
                <li key={s.no} className="flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-medium text-foreground">{label}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        <bdi>{when(s.start_at)}</bdi>
                      </span>
                    </span>
                    <Select value={c.action} onValueChange={(v) => setChoice((all) => ({ ...all, [s.n]: { action: v as ApiPhysioPauseAction, ...EMPTY } }))}>
                      <SelectTrigger className="w-40" aria-label={label}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACTIONS.map((a) => (
                          <SelectItem key={a} value={a}>
                            {t(a)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {c.action === "move" && got === null && <Skeleton className="h-10 w-full" />}
                  {c.action === "move" && days && (
                    <SlotFields value={c} days={days} others={soon.filter((x) => x.n !== s.n).map((x) => choiceOf(x.n))} label={label} onChange={(v) => setChoice((all) => ({ ...all, [s.n]: { action: "move", ...v } }))} />
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </ResponsiveDialog>
  )
}

/** The one of the emergency department has no doctor of the clinic behind it. */
const EMERGENCY = "emergency"

/** Overlay · Cleared · resume plan: which doctor said that the patient may go on, when, and what was said. It closes every open red flag of the plan. */
export function ClearFlagLive(props: PlanStepProps) {
  const { plan: p, onOpenChange, onDone } = props
  const t = useTranslations("physiotherapy.clear")
  const tf = useTranslations("physiotherapy.redFlag")
  const tp = useTranslations("physiotherapy.plan")
  const tm = useTranslations("physiotherapy.measure")
  const tr = useTranslations("physiotherapy.planSteps.refused")
  const tcm = useTranslations("common")
  const name = useApiName()
  const failed = useStepError()
  const closeChanged = useCloser(props)
  const [who, setWho] = React.useState("")
  const [at, setAt] = React.useState(nowHere)
  const [instruction, setInstruction] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const timeOk = pastMoment(at.date, at.time)
  const ok = !!who && timeOk && !!instruction.trim() && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data } = await clearPhysioRedFlag(p.no, { flag_ids: (p.clinical?.red_flags ?? []).map((f) => f.id), doctor_id: who === EMERGENCY ? null : Number(who), date: at.date, time: at.time, instruction: instruction.trim() })
      onOpenChange(false)
      onDone(data)
      // A plan that a person had paused before the flag stays paused (D518).
      if (data.status === "paused") toast.success(tf("mistakeToast"))
      else toast.success(tp("resumed"), { description: tp("resumedText") })
    } catch (e) {
      setSaving(false)
      failed(e, { again: () => void save(), changed: closeChanged })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={tp("banner.cleared")}
      description={<bdi>{`${p.no} · ${name(p.patient)}`}</bdi>}
      icon="tick-circle"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {tp("resume")}
        </Button>
      }
    >
      <Field label={t("who")} required>
        {(f) => (
          <Select value={who} onValueChange={setWho}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue placeholder={tm("choose")} />
            </SelectTrigger>
            <SelectContent>
              {(p.clinical?.doctors ?? []).map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {name(d)}
                </SelectItem>
              ))}
              <SelectItem value={EMERGENCY}>{t("emergency")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <WhenFields
        date={at.date}
        time={at.time}
        dateLabel={t("when")}
        timeLabel={tm("time")}
        error={at.date && at.time.length === 5 && !timeOk ? tr("time_in_future") : undefined}
        onDate={(date) => setAt((a) => ({ ...a, date }))}
        onTime={(time) => setAt((a) => ({ ...a, time }))}
      />
      <Field label={t("instruction")} required>
        {(f) => <Textarea {...f} rows={3} maxLength={1000} value={instruction} onChange={(e) => setInstruction(e.target.value)} />}
      </Field>
    </ResponsiveDialog>
  )
}

const REASONS: ApiPhysioDischargeReason[] = ["goals", "home", "stopped", "back"]

/** Overlay · Discharge: why and a short summary. It lists the bookings that are left; saving cancels them, and the plan can't be opened again. */
export function DischargeLive(props: PlanStepProps) {
  const { plan: p, onOpenChange, onDone } = props
  const t = useTranslations("physiotherapy.discharge")
  const tp = useTranslations("physiotherapy.plan")
  const tr = useTranslations("physiotherapy.planSteps.refused")
  const tm = useTranslations("physiotherapy.measure")
  const tcm = useTranslations("common")
  const name = useApiName()
  const when = useWhen()
  const failed = useStepError()
  const closeChanged = useCloser(props)
  const [reason, setReason] = React.useState<ApiPhysioDischargeReason | "">(p.complete ? "goals" : "")
  const [summary, setSummary] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const open = p.sessions.some((s) => s.status === "checked_in" || s.status === "in_session")
  const left = p.sessions.filter((s) => s.status === "upcoming")
  const ok = !!reason && !!summary.trim() && !open && !saving

  const save = async () => {
    if (!ok || !reason) return
    setSaving(true)
    try {
      const { data, doctor_told } = await dischargePhysioPlan(p.no, { reason, summary: summary.trim(), bookings: left.map((s) => s.n) })
      onOpenChange(false)
      onDone(data)
      toast.success(t("done"), { description: doctor_told && p.doctor ? <bdi>{t("doneTold", { doctor: name(p.doctor) })}</bdi> : undefined })
    } catch (e) {
      setSaving(false)
      failed(e, { again: () => void save(), changed: closeChanged })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: name(p.patient) })}
      description={<bdi>{p.no}</bdi>}
      icon="tick-circle"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} disabled={!ok}>
          {t("action")}
        </Button>
      }
    >
      {open && <Notice tone="warning" title={tr("session_open")} />}
      <Field label={t("reason")} required>
        {(f) => (
          <Select value={reason} onValueChange={(v) => setReason(v as ApiPhysioDischargeReason)}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue placeholder={tm("choose")} />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(r)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("summary")} required>
        {(f) => <Textarea {...f} rows={3} maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} />}
      </Field>
      {left.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-foreground">{t("cancels", { n: left.length })}</p>
          <ul className="flex flex-col gap-1 text-xs text-muted-foreground tabular-nums">
            {left.map((s) => (
              <li key={s.no}>
                <bdi>{`${tp("sessionN", { n: s.n })} · ${when(s.start_at)}`}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("final")}</p>
    </ResponsiveDialog>
  )
}
