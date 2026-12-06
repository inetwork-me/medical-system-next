"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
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

type Channel = "app" | "sms" | "email" | "doctor" | "pacs"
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
 * Overlay · Send report: patient app (the guardian's account for a child), SMS with a secure link, email the PDF
 * (off without an email on file), the ordering doctor's inbox (Messages — hidden when Messages is off), the PACS
 * link for the doctor; report language. Only signed exams go out. Swaps to the "report-sent" toast.
 */
export function SendDialog({ orderId, onOpenChange }: { orderId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.send")
  const { b, ar, doctorName } = useImgText()
  const o = useImagingOrder(orderId)
  const messages = isModuleEnabled("messages")
  const child = (o?.patient.ageMonths ?? 0) < 18 * 12
  const [on, setOn] = React.useState<Record<Channel, boolean>>({ app: true, sms: !!o?.patient.contact, email: false, doctor: messages, pacs: true })
  const [lang, setLang] = React.useState<Lang>("both")
  if (!o) return null

  const signed = signedCount(o) > 0
  const first = b(o.patient.name).split(" ")[0]
  const channels: Channel[] = ["app", "sms", "email", ...(messages ? (["doctor"] as Channel[]) : []), "pacs"]
  const picked = channels.filter((c) => on[c])
  const canSend = signed && picked.length > 0 && imgCan("send")
  const set = (c: Channel) => (v: boolean) => setOn((s) => ({ ...s, [c]: v }))

  const confirm = () => {
    if (!canSend) return
    const step = applyStep(o.id, (x) => send(x, picked, IMG_NOW, SIGNER))
    if (!step.ok) return
    onOpenChange(false)
    const names = picked.filter((c) => c !== "email").map((c) => t(`via.${c}`))
    const joined = ar ? names.join(" و") : names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} ${t("via.and")} ${names.at(-1)}`
    toast.success(t("toast"), { description: joined.charAt(0).toUpperCase() + joined.slice(1) })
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
        <Button onClick={confirm} disabled={!canSend}>
          {t("confirm")}
        </Button>
      }
    >
      {!signed && <Notice tone="warning">{t("notSigned")}</Notice>}
      <ChannelRow label={t("app")} hint={child ? t("appGuardian", { name: first }) : t("appPatient", { name: first })} checked={on.app} onCheckedChange={set("app")} />
      <ChannelRow
        label={t("sms")}
        hint={o.patient.contact ? <bdi>{t("smsTo", { phone: ltrRun(o.patient.contact.phone), rel: b(o.patient.contact.relation) })}</bdi> : t("noMobile")}
        checked={on.sms}
        onCheckedChange={set("sms")}
        disabled={!o.patient.contact}
      />
      <ChannelRow label={t("email")} hint={o.patient.email ?? t("noEmail")} checked={on.email} onCheckedChange={set("email")} disabled={!o.patient.email} />
      {messages && <ChannelRow label={t("doctor")} hint={doctorName(o.orderedBy)} checked={on.doctor} onCheckedChange={set("doctor")} />}
      <ChannelRow label={t("pacs")} hint={t("pacsHint")} checked={on.pacs} onCheckedChange={set("pacs")} />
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
