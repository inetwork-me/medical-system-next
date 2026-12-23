"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useDeliver, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent, sendNote } from "@/lib/patient-send"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { IMG_NOW, SIGNER } from "../data"
import { send, signedCount } from "../machine"
import { Notice, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep, useImagingOrder } from "../store"
import { useImgText } from "../text"
import type { ImagingOrder } from "../types"

/** The rows that stay switches next to the patient block: the ordering doctor's inbox and the PACS link. */
type Channel = "doctor" | "pacs"
type Lang = "both" | "ar" | "en"

function ChannelRow({ label, hint, checked, onCheckedChange, disabled }: { label: string; hint: React.ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border p-3", disabled && "opacity-70")}>
      <label htmlFor={id} className={cn("flex min-w-0 flex-1 flex-col gap-0.5", !disabled && "cursor-pointer")}>
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  )
}

/**
 * Overlay · Send report: the "Send to the patient" block (v15.4: SMS · WhatsApp · Email · Printed + the Nabdi app; a
 * child's go to the guardian), the ordering doctor's inbox (Messages — hidden when Messages is off), the PACS link for
 * the doctor; report language. Only signed exams go out. Swaps to the "report-sent" toast built from what was used.
 */
export function SendDialog({ orderId, onOpenChange }: { orderId: string; onOpenChange: (open: boolean) => void }) {
  const o = useImagingOrder(orderId)
  return o ? <SendForm o={o} onOpenChange={onOpenChange} /> : null
}

function SendForm({ o, onOpenChange }: { o: ImagingOrder; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.send")
  const { b, doctorName } = useImgText()
  const messages = isModuleEnabled("messages")
  const [on, setOn] = React.useState<Record<Channel, boolean>>({ doctor: messages, pacs: true })
  const [lang, setLang] = React.useState<Lang>("both")
  const reach = React.useMemo(() => reachOf(o.patient), [o.patient])
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const deliverIt = useDeliver()

  const signed = signedCount(o) > 0
  const channels: Channel[] = [...(messages ? (["doctor"] as Channel[]) : []), "pacs"]
  const picked = channels.filter((c) => on[c])
  const canSend = signed && patient.valid && imgCan("send")
  const set = (c: Channel) => (v: boolean) => setOn((s) => ({ ...s, [c]: v }))

  const confirm = () => {
    patient.setTried(true)
    if (!canSend) return
    const c = patient.choice
    const step = applyStep(o.id, (x) => send(x, picked, IMG_NOW, SIGNER, { event: sendEvent(c, IMG_NOW, SIGNER), note: sendNote(c, reach) }))
    if (!step.ok) return
    deliverIt(c, reach, { no: o.id, where: "imaging" })
    onOpenChange(false)
    const list = [...(on.doctor && messages ? [doctorName(o.orderedBy)] : []), ...words.parts(c), ...(on.pacs ? [t("via.pacs")] : [])]
    toast.success(t("toast"), { description: <bdi>{words.cap(words.join(list))}</bdi> })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.id), name: b(o.patient.name) })}</bdi>}
      icon="send-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-send-confirm" onClick={confirm} disabled={!canSend}>
          {t("confirm")}
        </Button>
      }
    >
      {!signed && <Notice tone="warning">{t("notSigned")}</Notice>}
      <SendToPatient state={patient} flow="im-send-patient" />
      <div data-flow="im-send-channels" className="flex flex-col gap-4">
        {messages && <ChannelRow label={t("doctor")} hint={doctorName(o.orderedBy)} checked={on.doctor} onCheckedChange={set("doctor")} />}
        <ChannelRow label={t("pacs")} hint={t("pacsHint")} checked={on.pacs} onCheckedChange={set("pacs")} />
      </div>
      <Field label={t("language")}>
        {(p) => (
          <Select value={lang} onValueChange={(v) => setLang(v as Lang)}>
            <SelectTrigger {...p} className="w-full">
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
