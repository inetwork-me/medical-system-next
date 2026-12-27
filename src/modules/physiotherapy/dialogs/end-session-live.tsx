"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, endPhysioSession } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import { usePtText } from "../text"
import { PainSelect, useSessionText, type SessionDialogProps } from "./start-session-live"

/** Overlay · End session: the end time and pain after. The session then waits for its note. */
export function EndSessionLive({ session, onOpenChange, onDone, onChanged }: SessionDialogProps) {
  const t = useTranslations("physiotherapy.end")
  const ts = useTranslations("physiotherapy.start")
  const { ar } = usePtText()
  const textOf = useSessionText()
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState(false)
  const [pain, setPain] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const ok = validTime(time) && pain !== "" && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    setTimeError(false)
    try {
      const { data } = await endPhysioSession(session.no, { time: time, pain_after: Number(pain) })
      onOpenChange(false)
      onDone(data)
      toast.success(t("toast"))
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && e.reason === "end_time") return setTimeError(true)
      if (e instanceof ApiError && e.status === 409) {
        toast.warning(ts("changed"))
        onOpenChange(false)
        onChanged()
        return
      }
      toast.error(t("failed"), { description: ts("failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: ar ? session.patient.name_ar : session.patient.name_en })}
      description={<bdi>{textOf(session)}</bdi>}
      icon="activity"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ts("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {t("action")}
        </Button>
      }
    >
      <Field label={t("time")} required error={timeError ? t("timeError") : undefined}>
        {(f) => (
          <Input
            {...f}
            inputMode="numeric"
            maxLength={5}
            placeholder="HH:MM"
            value={time}
            onChange={(e) => {
              setTime(e.target.value.replace(/[^\d:]/g, ""))
              setTimeError(false)
            }}
            aria-invalid={timeError || !validTime(time) || undefined}
            dir="ltr"
            startIcon={<Icon name="clock" size={20} />}
            className="tabular-nums rtl:text-right"
          />
        )}
      </Field>
      <Field label={t("pain")} required>
        {(f) => <PainSelect {...f} value={pain} onChange={setPain} placeholder={ts("painPick")} />}
      </Field>
    </ResponsiveDialog>
  )
}
