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
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import type { CriticalFinding } from "@/modules/imaging/types"
import { B, PT_NOW, PT_TODAY, SIGNER, addMins, minsBetween, timeOf } from "../data"
import { logRedFlag } from "../machine"
import { KvRow, Latin } from "../parts"
import { ptCan } from "../roles"
import { applyBoth, usePlans, useSessions } from "../store"
import { usePtText } from "../text"

type How = NonNullable<CriticalFinding["how"]>
const HOW: How[] = ["phone", "inPerson", "secureMessage"]
export const FINDINGS = {
  clot: B("Calf swelling and pain · left leg · possible clot", "تورّم وألم بالسمانة · الرجل اليسرى · احتمال جلطة"),
  chest: B("Chest pain or short of breath during exercise", "ألم بالصدر أو ضيق نفس وقت التمرين"),
  numb: B("New numbness or weakness in the leg", "تنميل أو ضعف جديد بالرجل"),
} as const
type FindingKey = keyof typeof FINDINGS

/**
 * Overlay · Report a red flag (destructive): what was found, patient, referring doctor + extension, found time and
 * "Call within: Now · session stopped"; Spoke to, How, Time of call, "The doctor repeated the finding back"
 * (required) and the doctor's instruction. Saving stops the session and pauses the plan ("red-flag-logged" toast).
 */
export function RedFlagDialog({ sessionId, onOpenChange }: { sessionId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.redFlag")
  const tc = useTranslations("imaging.call.howOpt")
  const { b, doctorName, doctors } = usePtText()
  const s = useSessions().find((x) => x.id === sessionId)
  const p = usePlans().find((x) => x.id === s?.planId)
  const [finding, setFinding] = React.useState<FindingKey>("clot")
  const [found, setFound] = React.useState(timeOf(addMins(PT_NOW, -3)))
  const [spokeTo, setSpokeTo] = React.useState(p?.referral.doctorId ?? "")
  const [how, setHow] = React.useState<How>("phone")
  const [time, setTime] = React.useState(timeOf(PT_NOW))
  const [readBack, setReadBack] = React.useState(false)
  const [instruction, setInstruction] = React.useState("")
  if (!s || !p) return null
  const doc = doctors.find((d) => d.key === p.referral.doctorId)
  const options = [p.referral.doctorId, ...doctors.filter((d) => d.active && d.clinic === doc?.clinic && d.key !== p.referral.doctorId).slice(0, 3).map((d) => d.key)]
  const ok = readBack && !!spokeTo && validTime(time) && validTime(found) && ptCan("redFlag")

  const save = () => {
    if (!ok) return
    const at = `${PT_TODAY}T${time}`
    const foundAt = `${PT_TODAY}T${found}`
    const step = applyBoth(s.id, (x, y) => logRedFlag(x, y, { finding: FINDINGS[finding], foundAt, calledTo: spokeTo, calledAt: at, how, readBack, instruction: instruction.trim() || undefined, loggedBy: SIGNER }))
    if (!step.ok) return
    onOpenChange(false)
    toast.success(t("toast"), { description: t("toastText", { doctor: doctorName(spokeTo), time, n: Math.max(0, minsBetween(foundAt, at)) }) })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{b(FINDINGS[finding])}</bdi>}
      icon="danger"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={save} disabled={!ok} data-flow="pt-rf-confirm">
          {t("confirm")}
        </Button>
      }
    >
      <Field label={t("finding")}>
        {(f) => (
          <Select value={finding} onValueChange={(v) => setFinding(v as FindingKey)}>
            <SelectTrigger {...f} data-flow="pt-rf-finding" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(FINDINGS) as FindingKey[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {b(FINDINGS[k])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <dl className="flex flex-col">
        <KvRow label={t("patient")}>
          {b(p.patient.name)} · <Latin>{p.patient.mrn}</Latin>
        </KvRow>
        <KvRow label={t("referredBy")}>{doc ? <bdi>{t("doctorExt", { doctor: doctorName(p.referral.doctorId), ext: doc.ext })}</bdi> : doctorName(p.referral.doctorId)}</KvRow>
        <KvRow label={t("callWithin")} tone="text-destructive">
          {t("now")}
        </KvRow>
      </dl>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("found")} required>
          {(f) => <TimeInput {...f} data-flow="pt-rf-found" value={found} onChange={setFound} />}
        </Field>
        <Field label={t("time")} required>
          {(f) => <TimeInput {...f} data-flow="pt-rf-time" value={time} onChange={setTime} />}
        </Field>
        <Field label={t("spokeTo")} required>
          {(f) => (
            <Select value={spokeTo} onValueChange={setSpokeTo}>
              <SelectTrigger {...f} data-flow="pt-rf-spoke" className="w-full">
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
          {(f) => (
            <Select value={how} onValueChange={(v) => setHow(v as How)}>
              <SelectTrigger {...f} data-flow="pt-rf-how" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOW.map((h) => (
                  <SelectItem key={h} value={h}>
                    {tc(h)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <label data-flow="pt-rf-readback" className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={readBack} onCheckedChange={(v) => setReadBack(v === true)} />
        {t("readBack")}
      </label>
      <Field label={t("instruction")}>{(f) => <Textarea {...f} data-flow="pt-rf-instruction" rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={t("instructionHint")} />}</Field>
    </ResponsiveDialog>
  )
}

function TimeInput({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  return (
    <Input
      {...rest}
      inputMode="numeric"
      maxLength={5}
      placeholder="HH:MM"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d:]/g, ""))}
      aria-invalid={!validTime(value) || undefined}
      dir="ltr"
      startIcon={<Icon name="clock" size={20} />}
      className="tabular-nums rtl:text-right"
    />
  )
}
