"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { IMG_NOW, IMG_TODAY, SIGNER, minsBetween, timeOf } from "../data"
import { logCall, minsToDeadline, uncalledCriticals } from "../machine"
import { KvRow, Latin } from "../parts"
import { imgCan } from "../roles"
import { applyStep, useImagingOrder } from "../store"
import { useImgText } from "../text"
import type { CriticalFinding } from "../types"
import { validTime } from "./start-scan"

const HOW: NonNullable<CriticalFinding["how"]>[] = ["phone", "inPerson", "secureMessage"]

/**
 * Overlay · Log critical call (destructive): patient, ordering doctor + extension, reported time and the call-by
 * deadline (found + 30 min, red); Spoke to, How, Time of call, "The doctor read the finding back" (required), the
 * doctor's instruction. Saving is what unblocks Sign & send; swaps to the "critical-logged" toast.
 */
export function CriticalCallDialog({ orderId, onOpenChange }: { orderId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.call")
  const { b, doctorName, doctors } = useImgText()
  const o = useImagingOrder(orderId)
  const [item] = React.useState(() => (o ? uncalledCriticals(o)[0] : undefined))
  const [spokeTo, setSpokeTo] = React.useState(o?.orderedBy ?? "")
  const [how, setHow] = React.useState<NonNullable<CriticalFinding["how"]>>("phone")
  const [time, setTime] = React.useState(timeOf(IMG_NOW))
  const [readBack, setReadBack] = React.useState(false)
  const [instruction, setInstruction] = React.useState("")
  if (!o || !item) return null

  const doc = doctors.find((d) => d.key === o.orderedBy)
  // The ordering doctor first, then doctors of the same clinic (covering), then the ER lead.
  const options = [o.orderedBy, ...doctors.filter((d) => d.active && d.clinic === doc?.clinic && d.key !== o.orderedBy).map((d) => d.key)]
  const left = minsToDeadline(item.deadline)
  const ok = readBack && !!spokeTo && validTime(time) && imgCan("logCall")

  const save = () => {
    if (!ok) return
    const at = `${IMG_TODAY}T${time}`
    const step = applyStep(o.id, (x) => logCall(x, item.exam.id, { calledTo: spokeTo, calledAt: at, how, readBack, action: instruction.trim() || undefined, loggedBy: SIGNER }))
    if (!step.ok) return
    onOpenChange(false)
    toast.success(t("toast"), { description: t("toastText", { doctor: doctorName(spokeTo), time, n: Math.max(0, minsBetween(item.finding.foundAt, at)) }) })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{b(item.finding.text)}</bdi>}
      icon="call-calling"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-cc-save" variant="destructive" onClick={save} disabled={!ok}>
          {t("confirm")}
        </Button>
      }
    >
      <dl data-flow="im-cc-details" className="flex flex-col">
        <KvRow label={t("patient")}>
          {b(o.patient.name)} · <Latin>{o.patient.mrn}</Latin>
        </KvRow>
        <KvRow label={t("doctor")}>{doc ? t("doctorExt", { doctor: doctorName(o.orderedBy), ext: doc.ext }) : doctorName(o.orderedBy)}</KvRow>
        <KvRow label={t("reported")}>
          <Latin>{timeOf(item.finding.foundAt)}</Latin>
        </KvRow>
        <KvRow label={t("callBy")} tone="text-destructive">
          <bdi>{t(left < 0 ? "overdue" : "left", { time: timeOf(item.deadline), n: Math.abs(left) })}</bdi>
        </KvRow>
      </dl>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("spokeTo")} required>
          {(p) => (
            <Select value={spokeTo} onValueChange={setSpokeTo}>
              <SelectTrigger {...p} data-flow="im-cc-spoke" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((k) => (
                  <SelectItem key={k} value={k}>
                    {doctorName(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("how")}>
          {(p) => (
            <Select value={how} onValueChange={(v) => setHow(v as typeof how)}>
              <SelectTrigger {...p} data-flow="im-cc-how" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOW.map((h) => (
                  <SelectItem key={h} value={h}>
                    {t(`howOpt.${h}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("time")} required className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
              data-flow="im-cc-time"
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, ""))}
              aria-invalid={!validTime(time) || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
      </div>

      <label data-flow="im-cc-readback" className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={readBack} onCheckedChange={(v) => setReadBack(v === true)} />
        {t("readBack")}
      </label>

      <Field label={t("instruction")}>{(p) => <Textarea {...p} data-flow="im-cc-instruction" rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={t("instructionHint")} />}</Field>
    </ResponsiveDialog>
  )
}
