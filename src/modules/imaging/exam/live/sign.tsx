"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, signImagingReports, type ApiImagingFlag, type ApiImagingPageExam, type ApiImagingOrderPage } from "@/lib/api"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { validPinShape } from "@/modules/records/pin"
import { FlagChip, ImgChip, Notice, ltrRun } from "../../parts"
import { useApiName } from "../header-live"
import { newKey } from "../images-source"
import { PinField } from "./order-dialogs"

const RANK: ApiImagingFlag[] = ["normal", "mild", "abnormal", "critical"]
const worst = (flags: ApiImagingFlag[]) => flags.reduce<ApiImagingFlag>((w, f) => (RANK.indexOf(f) > RANK.indexOf(w) ? f : w), "normal")
const NOTE_MAX = 1000

/**
 * Overlay · Sign & send on the real API: every exam that is ready with its worst flag, and what goes later. All of them are signed at once, in the versions
 * shown here; a report that changed meanwhile signs nothing. While a critical finding is not called in it says so and cannot sign; the server refuses too.
 * Of "Send to the patient" only Printed works: the paper opens after the signature.
 */
export function SignLive({
  order: page,
  onClose,
  onLogCall,
  onSigned,
  onChanged,
}: {
  order: ApiImagingOrderPage
  onClose: () => void
  onLogCall: () => void
  onSigned: (examNos: string[], copies: number) => void
  onChanged: () => void
}) {
  const t = useTranslations("imaging.sign")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const { order: o, exams, critical } = page
  const [note, setNote] = React.useState("")
  const [pin, setPin] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [wrongPin, setWrongPin] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const key = React.useRef<string | null>(null)
  // The API says whether the file has a mobile and an email, never which. Nothing is claimed about WhatsApp or the app.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: o.patient.name_en, ar: o.patient.name_ar },
    child: o.patient.age_months !== null && o.patient.age_months < 18 * 12,
    relation: SELF,
    mobile: page.reach?.mobile ? "—" : undefined,
    whatsapp: page.reach?.mobile ? "—" : undefined,
    waConsent: true,
    email: page.reach?.email ? "—" : undefined,
    app: false,
  }))
  const patient = useSendToPatient(reach)

  const ready = exams.filter((e): e is ApiImagingPageExam & { report: NonNullable<ApiImagingPageExam["report"]> } => e.ready && !!e.report)
  const later = exams.filter((e) => !e.ready && e.status !== "reported")
  const reported = exams.filter((e) => e.ready || e.status === "reported").length
  const blocked = !!critical?.uncalled
  const ok = !blocked && ready.length > 0 && patient.valid && !saving
  /** One line per sub-heading of a report, else per exam, with its worst flag. */
  const lines = ready.flatMap((e) => {
    const title = (s: (typeof e.report.sections)[number]) => name({ name_en: s.group_en, name_ar: s.group_ar }) || name(e)
    const groups = [...new Set(e.report.sections.map(title))]
    return groups.map((g) => ({ key: `${e.exam_no}:${g}`, name: g, flag: worst(e.report.sections.filter((s) => title(s) === g).map((s) => s.flag)) }))
  })

  const confirm = async () => {
    setTried(true)
    patient.setTried(true)
    if (!ok || (page.pin_required && !validPinShape(pin))) return
    setSaving(true)
    setWrongPin(false)
    key.current ??= newKey()
    try {
      const { data } = await signImagingReports(o.no, {
        request_key: key.current,
        exams: ready.map((e) => ({ exam_no: e.exam_no, version: e.report.version, lock_version: e.report.lock_version })),
        note: note.trim() || null,
        channels: patient.choice.channel === "printed" ? ["printed"] : [],
        pin: page.pin_required ? pin : null,
      })
      toast.success(t("toast"), { description: o.doctor ? <bdi>{name(o.doctor)}</bdi> : undefined })
      onSigned(data.exam_nos, patient.choice.copies)
    } catch (e) {
      setSaving(false)
      const code = e instanceof ApiError ? e.refused?.code : undefined
      if (code === "pin") {
        setPin("")
        setTried(false)
        return setWrongPin(true)
      }
      if (code || (e instanceof ApiError && e.status === 404)) {
        toast.warning(code === "critical_not_called" ? t("blocked", { n: 1 }) : t("changed"))
        return onChanged()
      }
      toast.error(tw("failed"), { description: tw("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(o.no), n: reported, m: exams.length })}</bdi>}
      icon="tick-circle"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-sign-save" onClick={() => void confirm()} disabled={!ok}>
          <Icon name="tick-circle" size={20} />
          {t("confirm")}
        </Button>
      }
    >
      {blocked ? (
        <Notice
          tone="destructive"
          title={t("blocked", { n: critical.uncalled })}
          action={
            page.can.log_call && (
              <Button variant="destructive" size="sm" onClick={onLogCall}>
                <Icon name="call-calling" size={18} />
                {t("logCall")}
              </Button>
            )
          }
        >
          {t("blockedText")}
        </Notice>
      ) : critical?.called_at ? (
        <Notice tone="info">{t("called", { n: critical.total, time: riyadhTime(critical.called_at) })}</Notice>
      ) : null}

      {ready.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{t("nothing")}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border">
          {lines.map((g) => (
            <li key={g.key} className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
              <span className="min-w-0 flex-1 text-sm text-foreground">{g.name}</span>
              <FlagChip flag={g.flag} />
            </li>
          ))}
          {later.length > 0 && (
            <li className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1 text-sm text-muted-foreground">{later.map(name).join(" · ")}</span>
              <ImgChip tone="muted">{t("later")}</ImgChip>
            </li>
          )}
        </ul>
      )}

      <SendToPatient state={patient} flow="im-sign-patient" />

      <Field label={t("note")}>
        {(p) => <Textarea {...p} dir="auto" rows={2} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("noteHint")} />}
      </Field>
      {page.pin_required && <PinField value={pin} onChange={setPin} tried={tried} wrong={wrongPin} />}
    </ResponsiveDialog>
  )
}
