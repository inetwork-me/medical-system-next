"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, logCriticalCall, type ApiCallHow, type ApiOrderPage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Latin, ltrRun } from "../parts"
import { riyadhTime } from "../worklist-source"
import { KvRow } from "./call-dialog"
import { callByOf, numText, rangeText, uncalledCriticals } from "./live"
import { useName, useNow } from "./use-live"

const HOW = { phone: "phone", in_person: "inPerson", secure_message: "secureMessage" } as const satisfies Record<ApiCallHow, string>
const validTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/**
 * Overlay · Log critical call on the real API (Log call / Log critical call; destructive), for the first critical value nobody has called
 * in (D186), or the one `first` names (the alert of Results to validate). Save stores the call and the page loads again, so the next value shows. A failed save keeps the dialog open with what was typed.
 */
export function CallLive({ order: o, first, onClose, onSaved }: { order: ApiOrderPage; first?: { test: string; analyte: string }; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("labs.call")
  const nameOf = useName()
  const now = useNow()
  const [item] = React.useState(() => (first && uncalledCriticals(o).find((c) => c.test.code === first.test && c.result.key === first.analyte)) ?? uncalledCriticals(o)[0])
  const [doctors] = React.useState(() => o.call_doctors ?? [])
  const [spokeTo, setSpokeTo] = React.useState(() => String(doctors.find((d) => d.id === o.doctor?.id)?.id ?? ""))
  const [how, setHow] = React.useState<ApiCallHow>("phone")
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState<"future" | "before_order" | null>(null)
  const [readBack, setReadBack] = React.useState(false)
  const [instruction, setInstruction] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  if (!item) return null

  const { result: r, test } = item
  const callBy = callByOf(item.resultedAt)
  const left = Math.floor((callBy - now) / 60_000)
  const doctor = doctors.find((d) => String(d.id) === spokeTo)
  const ok = readBack && !!doctor && validTime(time) && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    setTimeError(null)
    try {
      const { data } = await logCriticalCall(o.no, { test: test.code, analyte: r.key, resulted_at: item.resultedAt, spoke_to: doctor.id, how, time, read_back: readBack, instruction: instruction.trim() || null })
      toast.success(t("toast"), { description: t("toastText", { doctor: nameOf(doctor), time, n: data.minutes }) })
      onSaved()
    } catch (e) {
      setSaving(false)
      const time0 = e instanceof ApiError && e.status === 422 ? e.fieldErrors?.time?.[0] : undefined
      if (time0 === "future" || time0 === "before_order") return setTimeError(time0)
      if (e instanceof ApiError && (e.status === 404 || (e.status === 422 && (e.fieldErrors?.test || e.fieldErrors?.analyte)))) {
        toast.warning(t("changed"))
        return onSaved()
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{t("text", { analyte: nameOf(r), value: ltrRun(`${numText(r.value, r.decimals)} ${r.unit ?? ""}`.trim()), ref: ltrRun(rangeText(r)) })}</bdi>}
      icon="call-calling"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="lb-cc-save" variant="destructive" onClick={() => void save()} disabled={!ok}>
          {t("confirm")}
        </Button>
      }
    >
      <dl data-flow="lb-cc-details" className="flex flex-col">
        <KvRow label={t("patient")}>
          {nameOf(o.patient)} · <Latin>{o.patient.mrn}</Latin>
        </KvRow>
        <KvRow label={t("doctor")}>{o.doctor ? (o.doctor.ext ? t("doctorExt", { doctor: nameOf(o.doctor), ext: o.doctor.ext }) : nameOf(o.doctor)) : "—"}</KvRow>
        <KvRow label={t("resulted")}>
          <Latin>{riyadhTime(item.resultedAt)}</Latin>
        </KvRow>
        <KvRow label={t("callBy")} tone="text-destructive">
          <bdi>{t(left < 0 ? "overdue" : "left", { time: riyadhTime(callBy), n: Math.abs(left) })}</bdi>
        </KvRow>
      </dl>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("spokeTo")} required>
          {(p) => (
            <Select value={spokeTo} onValueChange={setSpokeTo}>
              <SelectTrigger {...p} data-flow="lb-cc-spoke" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {nameOf(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("how")}>
          {(p) => (
            <Select value={how} onValueChange={(v) => setHow(v as ApiCallHow)}>
              <SelectTrigger {...p} data-flow="lb-cc-how" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(HOW) as ApiCallHow[]).map((h) => (
                  <SelectItem key={h} value={h}>
                    {t(`howOpt.${HOW[h]}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("time")} required className="sm:col-span-2" error={timeError ? t(timeError === "future" ? "timeFuture" : "timeBefore") : undefined}>
          {(p) => (
            <Input
              {...p}
              data-flow="lb-cc-time"
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => {
                setTime(e.target.value.replace(/[^\d:]/g, ""))
                setTimeError(null)
              }}
              aria-invalid={timeError !== null || !validTime(time) || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
      </div>

      <label data-flow="lb-cc-readback" className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={readBack} onCheckedChange={(v) => setReadBack(v === true)} />
        {t("readBack")}
      </label>

      <Field label={t("instruction")}>{(p) => <Textarea {...p} data-flow="lb-cc-instruction" rows={3} maxLength={1000} value={instruction} onChange={(e) => setInstruction(e.target.value)} />}</Field>
    </ResponsiveDialog>
  )
}
