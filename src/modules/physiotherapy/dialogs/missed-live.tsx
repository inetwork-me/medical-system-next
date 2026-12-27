"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, getPhysioFreeTimes, missPhysioSession, type ApiPhysioFreeTimes, type ApiPhysioMissReason } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { ltrRun } from "../parts"
import { usePtText } from "../text"
import type { SessionDialogProps } from "./start-session-live"

const REASONS: ApiPhysioMissReason[] = ["forgot", "pain", "transport", "work", "insurance"]

/** "Sunday 3 Jan 09:15" of a free time. */
export function useSlotText() {
  const dates = useDates()
  return (date: string, start: string) => `${dates.weekdayLong(date)} ${dates.dayMonth(date)} ${ltrRun(start)}`
}

/**
 * Overlay · Mark as missed on the real API: the reason, the therapist's next free time and the message to the referring doctor. The time is
 * booked only when the user says that the patient agreed; otherwise the patient is called later. No SMS goes out yet, and it says so.
 */
export function MissedLive({ session, onOpenChange, onDone, onChanged }: SessionDialogProps) {
  const t = useTranslations("physiotherapy.missed")
  const tc = useTranslations("physiotherapy.checkIn")
  const ts = useTranslations("physiotherapy.start")
  const tb = useTranslations("physiotherapy.rebook")
  const tav = useTranslations("common.availability")
  const { ar } = usePtText()
  const slotText = useSlotText()
  const [reason, setReason] = React.useState<ApiPhysioMissReason>("forgot")
  const [free, setFree] = React.useState<ApiPhysioFreeTimes | "failed" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [offer, setOffer] = React.useState(true)
  const [agreed, setAgreed] = React.useState(false)
  const [tell, setTell] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const female = session.patient.sex === "female"

  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioFreeTimes(session.no, ctl.signal).then(
      (res) => setFree(res.data),
      () => {
        if (!ctl.signal.aborted) setFree("failed")
      }
    )
    return () => ctl.abort()
  }, [session.no, attempt])

  const day = free && free !== "failed" ? free.days[0] : undefined
  const slot = day?.times[0] ? { date: day.date, start: day.times[0] } : null
  const slotName = slot ? slotText(slot.date, slot.start) : ""

  const save = async () => {
    setSaving(true)
    try {
      const book = offer && agreed && slot
      const res = await missPhysioSession(session.no, { reason, tell_doctor: tell, ...(book ? { slot: book, agreed: true as const } : {}) })
      onOpenChange(false)
      onDone(res.data)
      const lines = [
        res.rebooked ? t("rebooked", { slot: slotName }) : offer && slot ? t("toastNoSms") : "",
        res.doctor_told ? t("toastDoctor", { doctor: ar ? res.doctor_told.name_ar : res.doctor_told.name_en }) : "",
      ].filter(Boolean)
      toast.success(t("toast"), { description: lines.length ? lines.join(" ") : undefined })
      if (tell && !res.doctor_told) toast.warning(t("doctorNotTold"))
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && (e.code === "slot_taken" || e.reason === "plan_paused")) {
        toast.warning(e.code === "slot_taken" ? t("slotTaken") : ts("paused"))
        setAgreed(false)
        setFree(null)
        setAttempt((n) => n + 1)
        return
      }
      if (e instanceof ApiError && e.reason === "too_early") {
        toast.warning(tc("tooEarly"))
        return
      }
      if (e instanceof ApiError && e.status === 409) {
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
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(session.plan.no), name: ar ? session.patient.name_ar : session.patient.name_en, time: session.start_at ? riyadhTime(session.start_at) : "" })}</bdi>}
      icon="calendar-remove"
      tone="destructive"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} disabled={saving}>
          {t("confirm")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t(female ? "whyF" : "whyM")}</p>
      <Field label={t("reason")}>
        {(f) => (
          <Select value={reason} onValueChange={(v) => setReason(v as ApiPhysioMissReason)}>
            <SelectTrigger {...f} className="w-full">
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
      {free === null && <Skeleton className="h-5 w-3/4" role="status" aria-label={tb("loading")} />}
      {free !== null && !slot && <p className="text-sm text-muted-foreground">{free !== "failed" && free.paused ? ts("paused") : tb("none")}</p>}
      {slot && (
        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox
              checked={offer}
              onCheckedChange={(v) => {
                setOffer(v === true)
                setAgreed(false)
              }}
            />
            <bdi>{t(female ? "offerF" : "offerM", { slot: slotName })}</bdi>
          </label>
          {offer && (
            <div className="flex flex-col gap-1.5 ps-7">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} />
                {tb("agreed")}
              </label>
              <span className="text-xs text-muted-foreground">{t("sms", { state: tav("thirdParty") })}</span>
            </div>
          )}
        </div>
      )}
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} />
        {t("tell")}
      </label>
    </ResponsiveDialog>
  )
}
