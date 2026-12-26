"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, finishImagingScan, type ApiImagingWorklistOrder } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { validTime } from "./dialogs/start-scan"
import { ltrRun } from "./parts"
import { useImgText } from "./text"

const decimal = (v: string) => v.replace(/[^\d.]/g, "")
const numberOf = (v: string) => (v.trim() === "" ? null : Number(v))
const inRange = (v: string, max: number) => v.trim() === "" || (Number.isFinite(Number(v)) && Number(v) <= max)

/** Overlay · Scan done: the end time, the dose and the number of images when known, the contrast given and any reaction. Ends one exam. */
export function ScanDoneLive({ order, onOpenChange, onDone, onChanged }: { order: ApiImagingWorklistOrder; onOpenChange: (open: boolean) => void; onDone: (order: ApiImagingWorklistOrder) => void; onChanged: () => void }) {
  const t = useTranslations("imaging.done")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.worklist")
  const { ar } = useImgText()
  const scanning = order.exams.filter((e) => e.status === "scanning")
  const [examNo, setExamNo] = React.useState(scanning[0]?.exam_no ?? "")
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState(false)
  const [dose, setDose] = React.useState("")
  const [images, setImages] = React.useState("")
  const [agent, setAgent] = React.useState("")
  const [ml, setMl] = React.useState("")
  const [reaction, setReaction] = React.useState(false)
  const [note, setNote] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const exam = scanning.find((e) => e.exam_no === examNo)
  const name = (n: { name_en: string; name_ar: string }) => (ar ? n.name_ar : n.name_en)
  const contrast = !!exam?.contrast
  const reacted = contrast && reaction
  const ok = !!exam && validTime(time) && inRange(dose, 999.99) && inRange(images, 65535) && (!contrast || inRange(ml, 999.9)) && (!reacted || !!note.trim()) && !saving

  const save = async () => {
    if (!exam || !ok) return
    setSaving(true)
    setTimeError(false)
    try {
      const res = await finishImagingScan(exam.exam_no, {
        time,
        dose_msv: numberOf(dose),
        images_count: numberOf(images),
        contrast_agent: contrast ? agent.trim() || null : null,
        contrast_ml: contrast ? numberOf(ml) : null,
        reaction: reacted,
        reaction_note: reacted ? note.trim() : null,
      })
      onOpenChange(false)
      onDone(res.data)
      toast.success(t("toast"), { description: <bdi>{name(exam)}</bdi> })
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && e.reason === "time") {
        setTimeError(true)
        return
      }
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
      title={t("title", { name: name(order.patient) })}
      description={
        <bdi>
          {ltrRun(order.no)}
          {exam && ` · ${name(exam)}`}
        </bdi>
      }
      icon="scan"
      width="sm:max-w-130"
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
      {scanning.length > 1 && (
        <Field label={tw("col.exams")} required>
          {(p) => (
            <Select value={examNo} onValueChange={setExamNo}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {scanning.map((e) => (
                  <SelectItem key={e.exam_no} value={e.exam_no}>
                    {name(e)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <Field label={t("time")} required error={timeError ? t("timeError") : undefined}>
        {(p) => (
          <Input
            {...p}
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("dose")}>
          {(p) => <Input {...p} inputMode="decimal" maxLength={6} value={dose} onChange={(e) => setDose(decimal(e.target.value))} aria-invalid={!inRange(dose, 999.99) || undefined} dir="ltr" className="tabular-nums rtl:text-right" />}
        </Field>
        <Field label={t("images")}>
          {(p) => <Input {...p} inputMode="numeric" maxLength={5} value={images} onChange={(e) => setImages(e.target.value.replace(/\D/g, ""))} aria-invalid={!inRange(images, 65535) || undefined} dir="ltr" className="tabular-nums rtl:text-right" />}
        </Field>
        {contrast && (
          <>
            <Field label={t("contrast")}>
              <Input maxLength={120} value={agent} onChange={(e) => setAgent(e.target.value)} />
            </Field>
            <Field label={t("contrastMl")}>
              {(p) => <Input {...p} inputMode="decimal" maxLength={5} value={ml} onChange={(e) => setMl(decimal(e.target.value))} aria-invalid={!inRange(ml, 999.9) || undefined} dir="ltr" className="tabular-nums rtl:text-right" />}
            </Field>
          </>
        )}
      </div>
      {contrast && (
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm font-medium">
          <Checkbox checked={reaction} onCheckedChange={(v) => setReaction(v === true)} />
          {t("reaction")}
        </label>
      )}
      {reacted && (
        <Field label={t("reactionNote")} required>
          <Textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      )}
    </ResponsiveDialog>
  )
}
