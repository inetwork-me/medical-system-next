"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  archiveClinic,
  getClinicPausePreview,
  pauseClinic,
  unarchiveClinic,
  type ApiAffected,
  type ApiClinicPausePreview,
  type ApiClinicWriteResult,
  type ClinicPauseReason,
} from "@/lib/api"
import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"
import { Field } from "@/components/ds/field"
import { DatePicker } from "@/components/ds/pickers"
import { ReassignBookings, type ReassignChoice } from "@/components/ds/reassign-bookings"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Icon } from "@/components/ds/icon"
import { Spinner } from "@/components/ds/spinner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ltr } from "@/modules/doctors/text"
import type { Clinic } from "./data"
import { useClinicText } from "./text"

/**
 * Clinic Settings on the real session (CLN-04): what the signed-in person may do, and the Pause and Archive dialogs that talk to the
 * API. The sample build keeps its own dialogs in settings.tsx. Bookings a pause or an archive would leave behind are counted by the
 * server and listed before anything happens; nothing is moved or cancelled unless the person picked it (D27). Moving to another
 * clinic, the waiting list and the SMS are not built: they stay on the screen, switched off and labelled (D49).
 */

/** One named permission of the session; false until signed in and in the sample build. */
function useHeld(name: string): boolean {
  return React.useSyncExternalStore(subscribeSignedIn, () => holdsPermission(name), () => false)
}

export function useClinicHolds() {
  const edit = useHeld("clinics.edit")
  const editOwn = useHeld("clinics.edit.own")
  const pause = useHeld("clinics.pause")
  const archive = useHeld("clinics.archive")
  const move = useHeld("appointments.edit")
  const moveOwn = useHeld("appointments.edit.own")
  return { edit: edit || editOwn, pause, archive, moves: move || moveOwn }
}

/** Today in Riyadh, as yyyy-mm-dd (the pause days are Saudi days whatever the clock of the PC says). */
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date())
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const fromIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)))
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Is the clinic paused now, or has a pause coming up (the page then offers Resume)? */
export const isPausedNow = (c: Clinic) => c.status === "paused" || (!!c.pausedUntil && c.pausedUntil > todayIso())

const REASONS: ClinicPauseReason[] = ["leave", "renovation", "training", "other"]

/** The sentence for a refusal of a pause or an archive; null when it is not one the screen has words for. */
type Refusal = "tooMany" | "changed" | "reason_from_past" | "reason_until_before_from" | "reason_too_long" | "reason_already_paused" | "reason_not_paused"
const REFUSALS: Record<string, Refusal> = {
  too_many_bookings: "tooMany",
  from_past: "reason_from_past",
  until_before_from: "reason_until_before_from",
  too_long: "reason_too_long",
  already_paused: "reason_already_paused",
  not_paused: "reason_not_paused",
}
function refusalKey(e: unknown): Refusal | null {
  if (!(e instanceof ApiError)) return null
  if (e.code === "affected_bookings") return "changed"
  return e.reason ? (REFUSALS[e.reason] ?? null) : null
}

type Previewed = { key: string; state: "ready"; data: ApiClinicPausePreview } | { key: string; state: "error" | "tooMany" }

/** Overlay · Pause clinic on the real session. The booked visits in the dates come from the server; the person picks where they go. */
export function LivePauseDialog({
  clinic: c,
  moves,
  onOpenChange,
  onDone,
}: {
  clinic: Clinic
  /** May the person move or cancel bookings (needs the right to edit appointments)? */
  moves: boolean
  onOpenChange: (o: boolean) => void
  onDone: (r: ApiClinicWriteResult, range: string) => void
}) {
  const t = useTranslations("clinics.pause")
  const ta = useTranslations("common.availability")
  const { b, dates, locale } = useClinicText()
  const [from, setFrom] = React.useState<Date | undefined>(() => fromIso(addDays(todayIso(), 1)))
  const [until, setUntil] = React.useState<Date | undefined>(() => fromIso(addDays(todayIso(), 3)))
  const [reason, setReason] = React.useState<ClinicPauseReason>("leave")
  const [choice, setChoice] = React.useState<ReassignChoice>("date")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [prev, setPrev] = React.useState<Previewed | null>(null)
  const f = from ? isoOf(from) : ""
  const u = until ? isoOf(until) : ""
  const bad = !f || !u || u < f
  const key = bad ? "" : `${f}|${u}|${attempt}`
  const name = b(c.name)
  const ar = locale === "ar"

  // The count follows the dates (a short wait after the last change); a late answer for older dates is dropped.
  React.useEffect(() => {
    if (!key) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      getClinicPausePreview(c.key, f, u, ctl.signal).then(
        (res) => setPrev({ key, state: "ready", data: res.data }),
        (e) => {
          if (e instanceof DOMException && e.name === "AbortError") return
          setPrev({ key, state: e instanceof ApiError && e.reason === "too_many_bookings" ? "tooMany" : "error" })
        }
      )
    }, 250)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [key, c.key, f, u])

  const current = prev && prev.key === key ? prev : null
  const counting = !bad && !current
  const data = current?.state === "ready" ? current.data : null
  const n = data?.total ?? 0
  const next = data?.next_days ?? null
  const dayLabel = (d: string) => (ar ? dates.weekday(d) : `${dates.weekdayShort(d)} ${dates.dayMonth(d)}`)
  const range = f.slice(0, 7) === u.slice(0, 7) ? `${Number(f.slice(8))}–${dates.dayMonth(u)}` : `${dates.dayMonth(f)}–${dates.dayMonth(u)}`
  const blocked = bad || counting || current?.state !== "ready" || (n > 0 && !moves)
  const problem = current?.state === "tooMany" ? t("tooMany") : current?.state === "error" ? t("countFailed") : n > 0 && !moves ? t("needsAppointments") : null

  const confirm = async () => {
    if (blocked || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await pauseClinic(c.key, { from: f, until: u, reason, notify: false, ...(n > 0 ? { plan: { mode: choice === "cancel" ? "cancel" : "spread" } } : {}) })
      onDone(res.data, range)
    } catch (e) {
      setBusy(false)
      const k = refusalKey(e)
      setError(k ? t(k) : t("failed"))
      if (k === "changed") setAttempt((a) => a + 1)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => (o || !busy) && onOpenChange(o)}
      title={t("title", { clinic: name })}
      description={t("text")}
      icon="pause-circle"
      tone="warning"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={blocked || busy}>
          {busy && <Spinner size="sm" tone="inverse" />}
          {t("confirm")}
        </Button>
      }
    >
      <div className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground" role="status">
        {counting ? <Spinner size="sm" /> : <Icon name="warning-2" size={18} className="shrink-0" />}
        <span>{counting ? t("counting") : t("warning", { n })}</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 md:gap-3">
        <Field label={t("from")}>{(p) => <DatePicker {...p} value={from} onChange={setFrom} placeholder="dd/mm/yyyy" />}</Field>
        <Field label={t("until")} error={f && u && u < f ? t("untilError") : undefined}>
          {(p) => <DatePicker {...p} value={until} onChange={setUntil} placeholder="dd/mm/yyyy" />}
        </Field>
      </div>
      <Field label={t("reason")}>
        {(p) => (
          <Select value={reason} onValueChange={(v) => setReason(v as ClinicPauseReason)}>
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
      {n > 0 && (
        <ReassignBookings
          target="clinic"
          count={n}
          department={{ name, short: b(c.short) }}
          value={choice}
          onValueChange={setChoice}
          onPick={() => {}}
          preview={next ? { days: next.days.map((d) => ({ key: d.date, label: dayLabel(d.date), n: d.n })), waiting: next.waiting } : undefined}
          unavailable={["clinic"]}
          notConnected
        />
      )}
      <div className="flex flex-col gap-0.5">
        <label className="flex items-center gap-2 text-sm opacity-60">
          <Checkbox checked={false} disabled />
          {t("notify")}
        </label>
        <span className="ps-6 text-xs text-muted-foreground">{ta("thirdParty")}</span>
      </div>
      {problem && (
        <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
          {problem}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </p>
      )}
    </ResponsiveDialog>
  )
}

/** Overlay · Archive clinic on the real session. A clinic with booked visits ahead is archived only when the person agrees to cancel them. */
export function LiveArchiveDialog({
  clinic: c,
  moves,
  onOpenChange,
  onDone,
}: {
  clinic: Clinic
  moves: boolean
  onOpenChange: (o: boolean) => void
  onDone: (r: ApiClinicWriteResult) => void
}) {
  const t = useTranslations("clinics.archive")
  const tp = useTranslations("clinics.pause")
  const tb = useTranslations("common.affectedBookings")
  const ta = useTranslations("common.availability")
  const { b, dates } = useClinicText()
  const [list, setList] = React.useState<ApiAffected | null>(null)
  const [agree, setAgree] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const name = b(c.name)
  const blocked = busy || (list !== null && (!agree || !moves))

  const confirm = async () => {
    if (blocked) return
    setBusy(true)
    setError(null)
    try {
      const res = await archiveClinic(c.key, list ? { mode: "cancel" } : undefined)
      onDone(res.data)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.code === "affected_bookings" && e.affected) {
        setList(e.affected)
        return
      }
      setError(e instanceof ApiError && e.reason === "too_many_bookings" ? t("tooMany") : t("failed"))
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => (o || !busy) && onOpenChange(o)}
      title={t("title", { clinic: name })}
      description={t("text")}
      icon="archive"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void confirm()} disabled={blocked}>
          {busy && <Spinner size="sm" tone="inverse" />}
          {t("confirm")}
        </Button>
      }
    >
      {list && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 rounded-lg bg-warning-soft p-3 text-xs text-warning-soft-foreground" role="status">
            <span className="flex items-start gap-2 font-medium tabular-nums">
              <Icon name="warning-2" size={18} className="shrink-0" />
              {t("bookingsTitle", { n: list.total })}
            </span>
            <span>{t("bookingsText")}</span>
          </div>
          <ul className="flex max-h-48 flex-col divide-y overflow-y-auto rounded-[10px] border bg-card">
            {list.items.map((x) => (
              <li key={x.id} className="flex flex-col gap-0.5 p-3">
                <span className="text-sm font-medium">{x.patient ? b({ en: x.patient.name_en, ar: x.patient.name_ar }) : tb("patientHidden")}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{ltr(`${dates.weekdayShort(x.date)} ${dates.dayMonth(x.date)} · ${x.start}`)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-0.5">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={agree} onCheckedChange={(v) => setAgree(v === true)} disabled={!moves} />
              {t("cancelThem")}
            </label>
            <span className="ps-6 text-xs text-muted-foreground">{ta("thirdParty")}</span>
            {!moves && <span className="ps-6 text-xs text-destructive">{tp("needsAppointments")}</span>}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
          {error}
        </p>
      )}
    </ResponsiveDialog>
  )
}

/** The Undo of the archive toast: the clinic comes back when its name is still free in the branch. */
export async function undoArchive(id: string, say: { failed: string; taken: string }) {
  try {
    await unarchiveClinic(id)
    return null
  } catch (e) {
    return e instanceof ApiError && e.reason === "name_taken" ? say.taken : say.failed
  }
}
