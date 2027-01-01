"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { AFFECTED_MANY, ApiError, getMoveSlots, previewDoctorHours, saveDoctorHours, type ApiCandidate, type ApiHoursPreview, type ApiDoctorSchedule, type ApiWriteResult, type HoursInput } from "@/lib/api"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Spinner } from "@/components/ds/spinner"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { type LoadSlots } from "./affected-bookings"
import { AffectedSection, useAffectedDecisions } from "./affected-plan"
import { WEEKDAYS, type Weekday } from "./data"
import { HoursEditorBody, useHoursEditor, type EditorDoctor, type HoursEditor, type HoursError } from "./edit-hours"
import { todayIso, useWriteError } from "./schedule-shared"
import { ltr, useDoctorText } from "./text"

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const weekdayIndex = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()
/** Default "Applies from": the next Sunday after today. */
const nextSundayAfter = (today: string) => {
  let d = addDays(today, 1)
  while (weekdayIndex(d) !== 0) d = addDays(d, 1)
  return d
}
const fmtH = (h: number) => (Number.isInteger(h) ? String(h) : h.toFixed(1))

/**
 * Overlay · Edit hours on the real session. The editor is the same as the sample build's; the checks come from the API:
 * every change of the week is sent to the preview (after a short pause), which names the shifts that are refused (order,
 * overlap, a room another doctor of the branch holds, D90) and lists the booked visits the hours leave outside them. Save
 * waits until each of those has been kept or moved, then stores the new hours from "Applies from" (earlier dates keep the
 * old hours).
 */
export function LiveHoursDialog({ id, data, refresh, onOpenChange, onResult }: { id: string; data: ApiDoctorSchedule; refresh: () => Promise<void>; onOpenChange: (o: boolean) => void; onResult: (r: ApiWriteResult) => void }) {
  const t = useTranslations("doctors.editHours")
  const { b, dates, locale } = useDoctorText()
  const writeError = useWriteError()

  // Saved hours that have not started yet open with their own start date, so saving again changes them and never clears them.
  const from = data.coming?.week ?? data.week
  const doctor = React.useMemo<EditorDoctor>(
    () => ({
      key: id,
      room: data.doctor.room ?? "",
      female: data.doctor.female,
      clinic: String(data.doctor.clinic?.id ?? ""),
      week: Object.fromEntries(
        WEEKDAYS.map((w) => [w, from[w].map((s) => ({ from: s.from, to: s.to, room: s.room ?? undefined, telehealth: s.telehealth || undefined }))])
      ) as EditorDoctor["week"],
    }),
    [id, data, from]
  )
  const [today] = React.useState(todayIso)
  const e = useHoursEditor(doctor, undefined, data.coming?.applies_from ?? nextSundayAfter(today))

  // The week as the API takes it, in the order drawn, so the index of a refused shift is the index on screen.
  const input = React.useMemo<HoursInput>(
    () => ({
      applies_from: e.applies,
      week: Object.fromEntries(WEEKDAYS.map((w) => [w, e.week[w].map((s) => ({ from: s.from, to: s.to, room: s.loc === "tele" ? null : s.loc, telehealth: s.loc === "tele" }))])),
    }),
    [e.applies, e.week]
  )
  const key = JSON.stringify(input)

  // The API's answer for one state of the form. While the form is ahead of it the last answer stays on screen and Save waits.
  type Answer = { key: string; preview: ApiHoursPreview | null; failed: boolean }
  const [answer, setAnswer] = React.useState<Answer | null>(null)
  const preview = answer?.preview ?? null
  const checking = !!e.applies && answer?.key !== key
  const checkFailed = !!e.applies && answer?.key === key && answer.failed
  React.useEffect(() => {
    if (!e.applies) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      previewDoctorHours(id, JSON.parse(key) as HoursInput, ctl.signal)
        .then((r) => setAnswer({ key, preview: r.data, failed: false }))
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return
          setAnswer((a) => ({ key, preview: a?.preview ?? null, failed: true }))
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [id, key, e.applies])

  // Errors: the ones the editor finds itself (order, overlap) and the ones the API names by day and position.
  const errors = React.useMemo(() => {
    const out: Record<string, HoursError> = { ...e.errors }
    for (const x of preview?.errors ?? []) {
      const day = WEEKDAYS[x.weekday] as Weekday | undefined
      const shift = day ? e.week[day][x.index] : undefined
      if (shift && !out[shift.id]) out[shift.id] = { kind: x.kind, room: x.room, doctor: x.doctor ? b({ en: x.doctor.name_en, ar: x.doctor.name_ar }) : undefined }
    }
    return out
  }, [e.errors, e.week, preview, b])

  const affected = preview?.affected ?? null

  // More than 5 bookings: the colleagues who could take them come with a second check (the first one stays fast).
  const [found, setFound] = React.useState<{ key: string; list: ApiCandidate[] } | null>(null)
  const many = !!affected && affected.total > AFFECTED_MANY && answer?.key === key
  React.useEffect(() => {
    if (!many || !e.applies) return
    const ctl = new AbortController()
    previewDoctorHours(id, JSON.parse(key) as HoursInput, ctl.signal, true)
      .then((r) => setFound({ key, list: r.data.candidates ?? [] }))
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return
        setFound({ key, list: [] })
      })
    return () => ctl.abort()
  }, [id, key, many, e.applies])
  const candidates = found?.key === key ? found.list : null
  const decided = useAffectedDecisions(affected && affected.total > 0 ? affected : null, candidates)
  const clinicName = data.doctor.clinic ? b({ en: data.doctor.clinic.name_en, ar: data.doctor.clinic.name_ar }) : ""
  const loadSlots = React.useCallback<LoadSlots>(
    async (date, booking, signal) => {
      const { week } = JSON.parse(key) as HoursInput
      return (await getMoveSlots(id, { date, appointment_id: booking.id, applies_from: e.applies || today, week }, signal)).data.slots.map((s) => s.start)
    },
    [id, key, e.applies, today]
  )

  const appliesError = !e.applies ? t("required") : e.applies < today ? t("past") : undefined
  const invalid = Object.keys(errors).length > 0 || !!appliesError || (preview ? !preview.valid : false)
  const needsChoice = !!affected && affected.total > 0 && !decided.ready
  const [saving, setSaving] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)

  const dayLabel = (iso: string) => (locale === "ar" ? dates.weekday(iso) : `${dates.weekdayShort(iso)} ${dates.dayMonth(iso)}`)
  const first = affected?.items[0]
  const sameDay = !!affected && affected.items.every((i) => i.date === first?.date)
  const conflictNote = !affected || !first ? "" : sameDay ? t("conflictOutside", { n: affected.total, date: dayLabel(first.date), time: "" }) : t("conflictMany", { n: affected.total, date: dayLabel(first.date) })

  const hours = preview?.hours
  const editor: HoursEditor = { ...e, errors, affected: affected?.total ?? 0, conflicts: [], h: hours?.total ?? e.h, was: hours?.was ?? e.was, workdays: hours?.days ?? e.workdays }

  const save = async () => {
    if (invalid || needsChoice || saving || checking) return
    setSaving(true)
    setFailure(null)
    try {
      const saved = await saveDoctorHours(id, JSON.parse(key) as HoursInput, decided.decisions)
      await refresh()
      onOpenChange(false)
      onResult(saved.data)
      toast.success(t("saved"), { description: ltr(t("savedText", { date: dayLabel(e.applies), h: fmtH(hours?.total ?? e.h) })) })
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : new ApiError(0, "network")
      if (apiErr.code === "affected_bookings" && apiErr.affected) {
        // Bookings changed since the preview: show the list again and ask again.
        setAnswer((a) => (a?.preview ? { ...a, preview: { ...a.preview, affected: apiErr.affected! } } : a))
      } else if (apiErr.code === "hours_invalid") {
        setAnswer((a) => (a?.preview ? { ...a, preview: { ...a.preview, valid: false, errors: apiErr.hoursErrors ?? a.preview.errors } } : a))
      } else setFailure(writeError(apiErr))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !saving && onOpenChange(o)}
      title={t("title", { name: b({ en: data.doctor.name_en, ar: data.doctor.name_ar }) })}
      description={t("text")}
      icon="clock"
      width="sm:max-w-170 max-h-[calc(100dvh-2rem)] overflow-y-auto"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={invalid || needsChoice || saving || checking || checkFailed}>
          {saving && <Spinner size="sm" tone="inverse" />}
          {t("save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <HoursEditorBody
          editor={editor}
          plan="keep"
          setPlan={() => undefined}
          appliesError={appliesError ?? (preview?.applies_error ? t(preview.applies_error === "past" ? "past" : "required") : undefined)}
          rooms={data.rooms}
          errorText={(x) =>
            x.kind === "order" ? t("errOrder") : x.kind === "overlap" ? t("errOverlap") : x.kind === "room_unknown" ? t("errRoomUnknown") : t("errRoom", { room: x.room ?? "", doctor: x.doctor ?? "" })
          }
          conflictNote={conflictNote}
          reassign={affected && affected.total > 0 ? <AffectedSection list={affected} candidates={candidates} clinic={clinicName} decided={decided} loadSlots={loadSlots} /> : undefined}
        />
        {checkFailed && (
          <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
            {t("checkFailed")}
          </p>
        )}
        {failure && (
          <p role="alert" className="rounded-[10px] bg-destructive/10 p-3 text-xs text-destructive">
            {failure}
          </p>
        )}
      </div>
    </ResponsiveDialog>
  )
}
