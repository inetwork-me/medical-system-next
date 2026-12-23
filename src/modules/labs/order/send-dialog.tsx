"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useDeliver, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent, sendNote } from "@/lib/patient-send"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { LAB_NOW, type LabOrder } from "../data"
import { releasedCount, send } from "../machine"
import { ltrRun } from "../parts"
import { labCan } from "../roles"
import { applyStep, useLabOrder, useLabRole } from "../store"
import { useLabText } from "../text"

/** The row that stays a switch next to the patient block: the ordering doctor's inbox. */
type Channel = "doctor"
type Lang = "both" | "ar" | "en"

function ChannelRow({ label, hint, checked, onCheckedChange, disabled }: { label: string; hint: React.ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div data-flow="lb-sd-doctor" className={cn("flex items-center gap-3 rounded-lg border p-3", disabled && "opacity-70")}>
      <label htmlFor={id} className={cn("flex min-w-0 flex-1 flex-col gap-0.5", !disabled && "cursor-pointer")}>
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  )
}

/**
 * Overlay · Send results (Report → Send results): the "Send to the patient" block (v15.4: SMS · WhatsApp · Email ·
 * Printed + the Nabdi app; a child's go to the guardian), the ordering doctor's inbox, and the report language. Only
 * released results go out. Send swaps to the "results-sent" toast built from what was used.
 */
export function SendDialog({ orderNo, onOpenChange }: { orderNo: string; onOpenChange: (open: boolean) => void }) {
  const o = useLabOrder(orderNo)
  return o ? <SendForm o={o} onOpenChange={onOpenChange} /> : null
}

function SendForm({ o, onOpenChange }: { o: LabOrder; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("labs.send")
  const { b, doctorName } = useLabText()
  const role = useLabRole()
  const [on, setOn] = React.useState<Record<Channel, boolean>>({ doctor: true })
  const [lang, setLang] = React.useState<Lang>("both")
  const reach = React.useMemo(() => reachOf(o.patient), [o.patient])
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const deliverIt = useDeliver()

  const released = releasedCount(o) > 0
  const canSend = released && patient.valid && labCan(role, "send")
  const set = (c: Channel) => (v: boolean) => setOn((s) => ({ ...s, [c]: v }))

  const confirm = () => {
    patient.setTried(true)
    if (!canSend) return
    const c = patient.choice
    const step = applyStep(o.no, (x) => send(x, "salma", LAB_NOW, { event: sendEvent(c, LAB_NOW, "salma"), note: sendNote(c, reach) }))
    if (!step.ok) return
    deliverIt(c, reach, { no: o.no, where: "lab" })
    onOpenChange(false)
    // "Dr. Ahmed Zaki, SMS and the Nabdi app" — «د. أحمد زكي والرسالة النصية وتطبيق نبضي».
    toast.success(t("toast"), { description: <bdi>{words.cap(words.join([...(on.doctor ? [doctorName(o.doctorId)] : []), ...words.parts(c)]))}</bdi> })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.no), name: b(o.patient.name) })}</bdi>}
      icon="send-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="lb-sd-save" onClick={confirm} disabled={!canSend}>
          {t("confirm")}
        </Button>
      }
    >
      {!released && (
        <p role="alert" className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground">
          <Icon name="warning-2" size={18} className="shrink-0" />
          {t("notReleased")}
        </p>
      )}
      <SendToPatient state={patient} flow="lb-sd" />
      <ChannelRow label={t("doctor")} hint={doctorName(o.doctorId)} checked={on.doctor} onCheckedChange={set("doctor")} />
      <Field label={t("language")}>
        {(p) => (
          <Select value={lang} onValueChange={(v) => setLang(v as Lang)}>
            <SelectTrigger {...p} data-flow="lb-sd-lang" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["both", "ar", "en"] as Lang[]).map((l) => (
                <SelectItem key={l} value={l}>
                  {t(`lang.${l}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </ResponsiveDialog>
  )
}
