"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, getPhysioFreeTimes, rebookPhysioSession, type ApiPhysioFreeTimes } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { usePtText } from "../text"
import { useSlotText } from "./missed-live"
import { useSessionText, type SessionDialogProps } from "./start-session-live"

/** Overlay · Book a new time for a missed session: the free times of its therapist, and the word that the patient agreed. */
export function RebookLive({ session, onOpenChange, onDone, onChanged }: SessionDialogProps) {
  const t = useTranslations("physiotherapy.rebook")
  const tm = useTranslations("physiotherapy.missed")
  const td = useTranslations("physiotherapy.today")
  const tc = useTranslations("physiotherapy.checkIn")
  const ts = useTranslations("physiotherapy.start")
  const tcm = useTranslations("common")
  const { ar } = usePtText()
  const dates = useDates()
  const slotText = useSlotText()
  const textOf = useSessionText()
  const [free, setFree] = React.useState<ApiPhysioFreeTimes | "failed" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [date, setDate] = React.useState("")
  const [start, setStart] = React.useState("")
  const [agreed, setAgreed] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const name = ar ? session.patient.name_ar : session.patient.name_en

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioFreeTimes(session.no, ctl.signal).then(
      ({ data }) => {
        setFree(data)
        // The next free time stands first; the user can pick any other.
        setDate(data.days[0]?.date ?? "")
        setStart(data.days[0]?.times[0] ?? "")
      },
      () => {
        if (!ctl.signal.aborted) setFree("failed")
      }
    )
    return () => ctl.abort()
  }, [session.no, attempt])

  const again = () => {
    setFree(null)
    setAgreed(false)
    setAttempt((n) => n + 1)
  }
  const days = free && free !== "failed" ? free.days : []
  const times = days.find((d) => d.date === date)?.times ?? []
  const ok = !!date && !!start && agreed && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data } = await rebookPhysioSession(session.no, { date, start, agreed: true })
      onOpenChange(false)
      onDone(data)
      toast.success(td("rebooked", { name }), { description: <bdi>{tm("rebooked", { slot: slotText(date, start) })}</bdi> })
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && (e.code === "slot_taken" || e.reason === "plan_paused")) {
        toast.warning(e.code === "slot_taken" ? tm("slotTaken") : ts("paused"))
        again()
        return
      }
      if (e instanceof ApiError && (e.status === 409 || e.reason === "plan_closed")) {
        toast.warning(tc("changed"))
        onOpenChange(false)
        onChanged()
        return
      }
      toast.error(t("failed"), { description: tc("failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name })}
      description={<bdi>{textOf(session)}</bdi>}
      icon="calendar-add"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tm("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {td("action.rebook")}
        </Button>
      }
    >
      {free === null && (
        <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-5 w-3/4" />
        </div>
      )}
      {free === "failed" && (
        <EmptyState
          icon="danger"
          title={td("loadFailed")}
          className="py-8"
          actions={
            <Button variant="outline" size="sm" onClick={again}>
              {tcm("actions.tryAgain")}
            </Button>
          }
        />
      )}
      {free !== null && free !== "failed" && days.length === 0 && (
        <EmptyState
          icon="calendar-remove"
          title={free.paused ? ts("paused") : t("none")}
          description={free.paused ? ts("pausedText") : t("noneText")}
          className="py-8"
        />
      )}
      {days.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("day")} required>
              {(f) => (
                <Select
                  value={date}
                  onValueChange={(v) => {
                    setDate(v)
                    setStart(days.find((d) => d.date === v)?.times[0] ?? "")
                    setAgreed(false)
                  }}
                >
                  <SelectTrigger {...f} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {days.map((d) => (
                      <SelectItem key={d.date} value={d.date}>
                        {`${dates.weekdayLong(d.date)} ${dates.dayMonth(d.date)}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            <Field label={t("time")} required>
              {(f) => (
                <Select
                  value={start}
                  onValueChange={(v) => {
                    setStart(v)
                    setAgreed(false)
                  }}
                >
                  <SelectTrigger {...f} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {times.map((x) => (
                      <SelectItem key={x} value={x}>
                        <bdi dir="ltr">{x}</bdi>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
            {t("agreed")}
          </label>
        </>
      )}
    </ResponsiveDialog>
  )
}
