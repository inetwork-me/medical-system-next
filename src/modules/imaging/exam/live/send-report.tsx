"use client"

import * as React from "react"
import { useTranslations, type NextIntlClientProvider } from "next-intl"

import { ApiError, sendImagingReports, type ApiImagingPaper } from "@/lib/api"
import { cn } from "@/lib/utils"
import { isModuleEnabled } from "@/lib/modules"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Notice, ltrRun } from "../../parts"
import { useApiName } from "../header-live"
import { newKey } from "../images-source"

const LANGS = ["both", "ar", "en"] as const
type Lang = (typeof LANGS)[number]
type PaperMessages = Record<"ar" | "en", React.ComponentProps<typeof NextIntlClientProvider>["messages"]>

export type PaperJob = { report: ApiImagingPaper; language: Lang; copies: number; messages: PaperMessages }

/** The imaging texts of both languages, for a copy in a language that is not the one of the screen. */
const loadMessages = async (): Promise<PaperMessages> => {
  const [ar, en] = await Promise.all([import("../../../../../messages/ar/imaging.json"), import("../../../../../messages/en/imaging.json")])
  return { ar: { imaging: ar.default }, en: { imaging: en.default } }
}

function ChannelRow({ label, hint, checked, onCheckedChange, disabled }: { label: string; hint: string; checked: boolean; onCheckedChange?: (v: boolean) => void; disabled?: boolean }) {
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
 * Overlay · Send report on the real API: the printed copies, and a staff chat message to the ordering doctor. The send is recorded first, then the copies open
 * in the print window in the chosen language. SMS, WhatsApp, email and the image link are outside services: shown switched off, and they say so.
 */
export function SendReportLive({ report, onClose, onStale, onSent }: { report: ApiImagingPaper; onClose: () => void; onStale: () => void; onSent: (job: Omit<PaperJob, "report">) => void }) {
  const t = useTranslations("imaging.send")
  const tw = useTranslations("imaging.write")
  const tav = useTranslations("common.availability")
  const name = useApiName()
  const { order: o, can } = report
  const messagesOn = isModuleEnabled("messages")
  const [doctor, setDoctor] = React.useState(messagesOn && report.doctor_inbox)
  const [lang, setLang] = React.useState<Lang>("both")
  const [saving, setSaving] = React.useState(false)
  // One key per send: pressing Send again after a failure repeats the same send, another choice is another send.
  const sent = React.useRef<{ body: string; key: string } | null>(null)
  // Only the name and the age: what is on the patient's file is not read here, so the block claims nothing about it.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: o.patient.name_en, ar: o.patient.name_ar },
    child: o.patient.age_months !== null && o.patient.age_months < 18 * 12,
    relation: SELF,
    waConsent: false,
    app: false,
  }))
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const canSend = can.download && patient.valid && !saving

  const confirm = async () => {
    patient.setTried(true)
    if (!canSend) return
    setSaving(true)
    const { copies } = patient.choice
    const body = { channels: [...(doctor ? (["doctor"] as const) : []), "printed" as const], language: lang }
    const text = JSON.stringify({ ...body, copies })
    if (sent.current?.body !== text) sent.current = { body: text, key: newKey() }
    try {
      // The texts of the copies first: once the send is recorded, the print must not fail.
      const messages = await loadMessages()
      await sendImagingReports(o.no, { ...body, request_key: sent.current.key })
      toast.success(t("toast"), { description: <bdi>{words.cap(words.join([...(doctor && o.doctor ? [name(o.doctor)] : []), ...words.parts(patient.choice)]))}</bdi> })
      onSent({ language: lang, copies, messages })
    } catch (e) {
      setSaving(false)
      const code = e instanceof ApiError ? e.refused?.code : undefined
      if (code || (e instanceof ApiError && e.status === 404)) {
        toast.warning(code === "not_signed" ? t("notSigned") : tw("failed"))
        return onStale()
      }
      toast.error(tw("failed"), { description: tw("loadFailedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.no), name: name(o.patient) })}</bdi>}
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
      {!can.download && <Notice tone="warning">{t("notSigned")}</Notice>}
      <SendToPatient state={patient} />
      {messagesOn && (
        <ChannelRow
          label={t("doctor")}
          hint={[o.doctor && name(o.doctor), !report.doctor_inbox && tav("notAvailable")].filter(Boolean).join(" · ")}
          checked={doctor}
          onCheckedChange={setDoctor}
          disabled={!report.doctor_inbox}
        />
      )}
      <ChannelRow label={t("pacs")} hint={`${t("pacsHint")} · ${tav("thirdParty")}`} checked={false} disabled />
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
