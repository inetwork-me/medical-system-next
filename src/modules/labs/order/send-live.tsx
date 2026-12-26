"use client"

import * as React from "react"
import { useTranslations, type NextIntlClientProvider } from "next-intl"

import { ApiError, sendLabReport, type ApiLabReport, type ApiLabReportLang, type ApiOrderPage } from "@/lib/api"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ltrRun } from "../parts"
import { ChannelRow } from "./send-dialog"
import { useName } from "./use-live"

type LabMessages = Record<"ar" | "en", React.ComponentProps<typeof NextIntlClientProvider>["messages"]>

/** The lab texts of both languages, for a copy in a language that is not the one of the screen. */
const loadLabMessages = async (): Promise<LabMessages> => {
  const [ar, en] = await Promise.all([import("../../../../messages/ar/labs.json"), import("../../../../messages/en/labs.json")])
  return { ar: { labs: ar.default }, en: { labs: en.default } }
}

export type PrintJob = { report: ApiLabReport; language: ApiLabReportLang; copies: number; messages: LabMessages }

const LANGS: ApiLabReportLang[] = ["both", "ar", "en"]

/** A uuid; `crypto.randomUUID` is missing on a page without https. */
const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)))

/**
 * Overlay · Send results on the real API. The printed copy works: the send is recorded, then the copies open in the print window in the
 * chosen language. SMS, WhatsApp, email and the patient app are shown switched off (D101), and so is the doctor's inbox (D49).
 */
export function SendLive({
  order: o,
  reach: onFile,
  released,
  onClose,
  onStale,
  onSent,
}: {
  order: ApiOrderPage
  reach: NonNullable<ApiLabReport["reach"]>
  released: boolean
  onClose: () => void
  /** The order changed meanwhile: show it as it is now. */
  onStale: () => void
  onSent: (job: PrintJob) => void
}) {
  const t = useTranslations("labs.send")
  const tav = useTranslations("common.availability")
  const nameOf = useName()
  const [lang, setLang] = React.useState<ApiLabReportLang>("both")
  const [saving, setSaving] = React.useState(false)
  // One key per send: pressing Send again after a failure repeats the same send, another choice is another send.
  const sent = React.useRef<{ body: string; key: string } | null>(null)
  // The API says whether the file has a mobile and an email, never which. Nothing is claimed about WhatsApp or the app.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: o.patient.name_en, ar: o.patient.name_ar },
    child: o.patient.age_months !== null && o.patient.age_months < 18 * 12,
    relation: SELF,
    mobile: onFile.mobile ? "—" : undefined,
    whatsapp: onFile.mobile ? "—" : undefined,
    waConsent: true,
    email: onFile.email ? "—" : undefined,
    app: false,
  }))
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const canSend = released && patient.valid && !saving

  const confirm = async () => {
    if (!canSend) return
    setSaving(true)
    const { copies, handOver } = patient.choice
    const body = { channels: ["printed" as const], language: lang, copies, hand_over: handOver }
    const text = JSON.stringify(body)
    if (sent.current?.body !== text) sent.current = { body: text, key: newKey() }
    try {
      // The texts of the copies first: once the send is recorded, the print must not fail.
      const messages = await loadLabMessages()
      const { data } = await sendLabReport(o.no, { ...body, client_key: sent.current.key })
      toast.success(t("toast"), { description: <bdi>{words.cap(words.join(words.parts(patient.choice)))}</bdi> })
      onSent({ report: data.report, language: data.send.language, copies: data.send.copies, messages })
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && (e.status === 404 || (e.status === 422 && e.fieldErrors?.tests))) {
        toast.warning(t("notReleased"))
        return onStale()
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.no), name: nameOf(o.patient) })}</bdi>}
      icon="send-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={!canSend}>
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
      <SendToPatient state={patient} />
      <ChannelRow label={t("doctor")} hint={[o.doctor && nameOf(o.doctor), tav("notAvailable")].filter(Boolean).join(" · ")} checked={false} onCheckedChange={() => {}} disabled />
      <Field label={t("language")}>
        {(p) => (
          <Select
            value={lang}
            onValueChange={(v) => {
              const next = LANGS.find((l) => l === v)
              if (next) setLang(next)
            }}
          >
            <SelectTrigger {...p} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGS.map((l) => (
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
