"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, addImagingAddendum, cancelImagingExam, type ApiImagingOrderExam, type ApiImagingOrderPage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { PIN_LENGTH, validPinShape } from "@/modules/records/pin"
import { Notice, ltrRun } from "../../parts"
import { useApiName } from "../header-live"
import { newKey } from "../images-source"

const MIN_TEXT = 3
const CANCEL_MAX = 200
const REASON_MAX = 500
const TEXT_MAX = 10_000

/** The exam a dialog is about, asked only when there is more than one. */
export function ExamPick({ exams, value, onChange }: { exams: ApiImagingOrderExam[]; value: string; onChange: (examNo: string) => void }) {
  const t = useTranslations("imaging.rescan")
  const name = useApiName()
  if (exams.length < 2) return null
  return (
    <Field label={t("exam")} required>
      {(p) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...p} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {exams.map((x) => (
              <SelectItem key={x.exam_no} value={x.exam_no}>
                {name(x)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  )
}

/** The signing PIN, only when the clinic asks for one (as on a visit note). */
export function PinField({ value, onChange, tried, wrong }: { value: string; onChange: (v: string) => void; tried: boolean; wrong: boolean }) {
  const t = useTranslations("records.sign")
  return (
    <Field label={t("pin")} required helper={t("pinHint", { n: PIN_LENGTH })} error={tried && !validPinShape(value) ? t("pinError") : wrong ? t("pinWrong") : undefined}>
      <Input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        maxLength={PIN_LENGTH}
        value={value}
        onChange={(ev) => onChange(ev.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
        startIcon={<Icon name="lock" size={20} className="text-muted-foreground" />}
        className="tracking-[0.3em]"
      />
    </Field>
  )
}

/** Overlay · Cancel exam: before the scan only, with a reason. An invoiced exam needs a credit note, which Billing makes. */
export function CancelExamLive({ order: page, onClose, onSaved }: { order: ApiImagingOrderPage; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("imaging.exam.cancel")
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const [exams] = React.useState(() => page.exams.filter((e) => e.can.cancel))
  const [examNo, setExamNo] = React.useState(exams[0]?.exam_no ?? "")
  const [reason, setReason] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const e = exams.find((x) => x.exam_no === examNo)
  const ok = !!e && reason.trim().length >= MIN_TEXT && !saving

  const confirm = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data } = await cancelImagingExam(e.exam_no, reason.trim())
      toast.success(t("toast"), { description: <bdi>{data.invoiced ? t("invoiced") : name(e)}</bdi> })
      onSaved()
    } catch (err) {
      setSaving(false)
      if (err instanceof ApiError && (err.refused || err.status === 404)) {
        toast.warning(ts("changed"))
        return onSaved()
      }
      toast.error(tw("failed"), { description: tw("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("action")}
      description={<bdi>{e ? `${ltrRun(e.exam_no)} · ${name(e)}` : ltrRun(page.order.no)}</bdi>}
      icon="close-circle"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {te("back")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void confirm()} disabled={!ok}>
          {t("action")}
        </Button>
      }
    >
      <ExamPick exams={exams} value={examNo} onChange={setExamNo} />
      {e?.invoiced && <Notice tone="warning">{t("invoiced")}</Notice>}
      <Field label={t("reason")} required>
        {(p) => <Textarea {...p} dir="auto" rows={3} maxLength={CANCEL_MAX} value={reason} onChange={(ev) => setReason(ev.target.value)} />}
      </Field>
    </ResponsiveDialog>
  )
}

/** Overlay · Add addendum (D381): a dated, signed part under a signed report, which itself never changes. A critical one needs a call, like any other finding. */
export function AddendumLive({ order: page, onClose, onSaved }: { order: ApiImagingOrderPage; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("imaging.exam.addendum")
  const te = useTranslations("imaging.exam")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const [exams] = React.useState(() => page.exams.filter((e) => e.can.addendum))
  const [examNo, setExamNo] = React.useState(exams[0]?.exam_no ?? "")
  const [reason, setReason] = React.useState("")
  const [text, setText] = React.useState("")
  const [critical, setCritical] = React.useState(false)
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [wrongPin, setWrongPin] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  // One key per addendum and exam: a repeat after a lost answer adds nothing twice.
  const keys = React.useRef<Record<string, string>>({})
  const e = exams.find((x) => x.exam_no === examNo)
  const ok = !!e && reason.trim().length >= MIN_TEXT && text.trim().length >= MIN_TEXT && !saving

  const confirm = async () => {
    setTried(true)
    if (!ok || (page.pin_required && !validPinShape(pin))) return
    setSaving(true)
    setWrongPin(false)
    const key = (keys.current[e.exam_no] ??= newKey())
    try {
      await addImagingAddendum(e.exam_no, { request_key: key, reason: reason.trim(), text: text.trim(), critical, pin: page.pin_required ? pin : null })
      toast.success(t("toast"), { description: <bdi>{name(e)}</bdi> })
      onSaved()
    } catch (err) {
      setSaving(false)
      const code = err instanceof ApiError ? err.refused?.code : undefined
      if (code === "pin") {
        setPin("")
        setTried(false)
        return setWrongPin(true)
      }
      if (code || (err instanceof ApiError && err.status === 404)) {
        // What was typed stays: only a signed report takes an addendum.
        return void toast.warning(ts("changed"))
      }
      toast.error(tw("failed"), { description: tw("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("action")}
      description={<bdi>{e ? `${ltrRun(e.exam_no)} · ${name(e)}` : ltrRun(page.order.no)}</bdi>}
      icon="document-text"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {te("back")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={!ok}>
          {t("action")}
        </Button>
      }
    >
      <ExamPick exams={exams} value={examNo} onChange={setExamNo} />
      <Field label={t("reason")} required>
        {(p) => <Input {...p} dir="auto" maxLength={REASON_MAX} value={reason} onChange={(ev) => setReason(ev.target.value)} />}
      </Field>
      <Field label={t("text")} required>
        {(p) => <Textarea {...p} dir="auto" rows={5} maxLength={TEXT_MAX} value={text} onChange={(ev) => setText(ev.target.value)} />}
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={critical} onCheckedChange={(v) => setCritical(v === true)} />
        {t("critical")}
      </label>
      {page.pin_required && <PinField value={pin} onChange={setPin} tried={tried} wrong={wrongPin} />}
    </ResponsiveDialog>
  )
}
