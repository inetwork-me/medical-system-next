"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import {
  ADDENDUM_REASONS,
  ApiError,
  addPhysioReportAddendum,
  sendPhysioReport,
  signPhysioReport,
  type ApiAddendumReason,
  type ApiPhysioPlanFrame,
  type ApiPhysioReport,
  type ApiPhysioReportChannel,
  type ApiPhysioReportLanguage,
  type ApiPhysioReportPage,
} from "@/lib/api"
import { isModuleEnabled } from "@/lib/modules"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { newKey } from "@/modules/imaging/exam/images-source"
import { useHolds } from "@/modules/labs/worklist-source"
import { PIN_LENGTH, validPinShape } from "@/modules/records/pin"
import { Notice, TrendChip, ltrRun } from "../parts"
import { useApiName } from "../plan/frame-live"
import { loadPaperMessages, type ReportCopies } from "../plan/report-paper"
import { useReportText } from "../plan/report-text"

const LANGS: ApiPhysioReportLanguage[] = ["both", "ar", "en"]
const RANK = ["above", "below", "improving", "on"] as const

type Props = {
  plan: ApiPhysioPlanFrame
  page: ApiPhysioReportPage
  report: ApiPhysioReport
  onOpenChange: (open: boolean) => void
  /** The page as it is after the step, and the copies to print. */
  onDone: (page: ApiPhysioReportPage, copies?: ReportCopies) => void
  /** What a refused step does: a newer report, a rule, or no answer. */
  onFailed: (e: unknown, again: () => void) => void
}

/** The patient, for the "Send to the patient" block. Only the name and the age: what is on the file is not read here, so the block claims nothing about it. */
function usePatient(p: ApiPhysioPlanFrame) {
  const [reach] = React.useState<Reach>(() => ({
    name: { en: p.patient.name_en, ar: p.patient.name_ar },
    child: p.patient.age_months !== null && p.patient.age_months < 18 * 12,
    relation: SELF,
    waConsent: false,
    app: false,
  }))
  const [on, setOn] = React.useState(true)
  return { on, setOn, state: useSendToPatient(reach), words: useSendWords(reach) }
}

/** One key per step: pressing the button again after a failure repeats the same step, another choice is another one. */
function useRequestKey() {
  const last = React.useRef<{ body: string; key: string } | null>(null)
  return (body: unknown) => {
    const text = JSON.stringify(body)
    if (last.current?.body !== text) last.current = { body: text, key: newKey() }
    return last.current.key
  }
}

function SwitchRow({ label, hint, checked, onCheckedChange, disabled }: { label: string; hint?: string; checked: boolean; onCheckedChange: (v: boolean) => void; disabled?: boolean }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
    </div>
  )
}

/** The printed copies are optional (D101): the switch closes the block. */
function PatientBlock({ patient, flow }: { patient: ReturnType<typeof usePatient>; flow?: string }) {
  const t = useTranslations("physiotherapy.send")
  return (
    <>
      <SwitchRow label={t("patient")} checked={patient.on} onCheckedChange={patient.setOn} />
      {patient.on && <SendToPatient state={patient.state} flow={flow} />}
    </>
  )
}

/**
 * Overlay · Sign and send the progress report: the measures below goal, one row per group with its trend, the tests that wait, the copies for the patient and
 * a note to the doctor. The referring doctor gets a message in the inbox; nothing goes to the insurer by itself.
 */
export function SignReportLive({ plan: p, page, report: r, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("physiotherapy.sign")
  const tr = useTranslations("records.sign")
  const third = useTranslations("common.availability")("thirdParty")
  const name = useApiName()
  const locale = useLocale() === "ar" ? "ar" : "en"
  const maySend = useHolds("physiotherapy.reports.send")
  const patient = usePatient(p)
  const keyOf = useRequestKey()
  const groups = useReportText()(p, page, r).groups
  const [note, setNote] = React.useState("")
  const [pin, setPin] = React.useState("")
  const [wrong, setWrong] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const below = r.groups.flatMap((g) => g.rows).filter((m) => m.trend === "below" || m.trend === "above").length
  const toDoctor = maySend && page.doctor_inbox && isModuleEnabled("messages")
  const prints = maySend && patient.on
  const ready = !busy && (!page.pin_required || validPinShape(pin)) && (!prints || patient.state.valid)

  const sign = async () => {
    patient.state.setTried(true)
    if (!ready || r.id === null || !r.fingerprint) return
    setBusy(true)
    const channels: ApiPhysioReportChannel[] = [...(toDoctor ? (["doctor"] as const) : []), ...(prints ? (["printed"] as const) : [])]
    const body = { version: r.version, fingerprint: r.fingerprint, note: note.trim() || undefined, channels, language: "both" as const }
    try {
      // The texts of the copies first: once the report is signed, the print must not fail.
      const messages = prints ? await loadPaperMessages() : null
      const { data } = await signPhysioReport(r.id, { ...body, locale, request_key: keyOf(body), pin: page.pin_required ? pin : undefined })
      onOpenChange(false)
      const to = [...(toDoctor && p.doctor ? [name(p.doctor)] : []), ...(prints ? patient.words.parts(patient.state.choice) : [])]
      toast.success(channels.length ? t("toast") : t("signed"), { description: to.length ? <bdi>{patient.words.cap(patient.words.join(to))}</bdi> : ltrRun(p.no) })
      onDone(data, messages ? { language: "both", copies: patient.state.choice.copies, messages } : undefined)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.fieldErrors?.pin) {
        setWrong(true)
        return
      }
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) onOpenChange(false)
      onFailed(e, () => void sign())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !busy && onOpenChange(open)}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(p.no), n: r.session, of: r.of })}</bdi>}
      icon="document-text"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void sign()} disabled={!ready}>
          {t("confirm")}
        </Button>
      }
    >
      {below > 0 && (
        <Notice tone="warning">
          {p.payer && r.more_sessions !== null ? (
            <>
              <bdi>{t("warn", { n: below, payer: name(p.payer), from: r.of + 1, to: r.of + r.more_sessions })}</bdi> {third}
            </>
          ) : (
            <bdi>{t("warnShort", { n: below })}</bdi>
          )}
        </Notice>
      )}
      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {groups.map((g) => {
          const trend = RANK.find((k) => g.rows.some((x) => x.trend === k))
          return (
            <li key={g.key} className="flex items-center gap-3 border-b px-3 py-2.5 text-sm last:border-b-0">
              <span className="min-w-0 flex-1">{g.title}</span>
              {trend ? <TrendChip trend={trend} /> : <span className="text-xs text-muted-foreground">—</span>}
            </li>
          )
        })}
        {r.planned.length > 0 && (
          <li className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1">{t("plannedTests")}</span>
            <span className="text-xs text-muted-foreground">{t("later")}</span>
          </li>
        )}
      </ul>
      {maySend && <PatientBlock patient={patient} flow="pt-sign-patient" />}
      <Field label={t("note")}>
        {(f) => (
          <Textarea
            {...f}
            rows={2}
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={r.more_sessions !== null && r.per_week !== null ? t("noteHint", { n: r.more_sessions, w: r.per_week }) : undefined}
          />
        )}
      </Field>
      {page.pin_required && (
        <Field label={tr("pin")} required helper={tr("pinHint", { n: PIN_LENGTH })} error={wrong ? tr("pinWrong") : undefined}>
          {(f) => (
            <Input
              {...f}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              dir="ltr"
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, ""))
                setWrong(false)
              }}
            />
          )}
        </Field>
      )}
    </ResponsiveDialog>
  )
}

/** Overlay · Send report: printed copies for the patient, the referring doctor's inbox and the language of the copies. */
export function SendReportLive({ plan: p, page, report: r, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("physiotherapy.send")
  const tav = useTranslations("common.availability")
  const name = useApiName()
  const messagesOn = isModuleEnabled("messages")
  const inbox = messagesOn && page.doctor_inbox
  const patient = usePatient(p)
  const keyOf = useRequestKey()
  const [doctor, setDoctor] = React.useState(inbox)
  const [lang, setLang] = React.useState<ApiPhysioReportLanguage>("both")
  const [busy, setBusy] = React.useState(false)
  const ready = !busy && (doctor || patient.on) && (!patient.on || patient.state.valid)

  const send = async () => {
    patient.state.setTried(true)
    if (!ready || r.id === null) return
    setBusy(true)
    const { copies } = patient.state.choice
    const body = { channels: [...(doctor ? (["doctor"] as const) : []), ...(patient.on ? (["printed"] as const) : [])], language: lang }
    try {
      const messages = patient.on ? await loadPaperMessages() : null
      const { data } = await sendPhysioReport(r.id, { ...body, request_key: keyOf({ ...body, copies }) })
      onOpenChange(false)
      const to = [...(doctor && p.doctor ? [name(p.doctor)] : []), ...(patient.on ? patient.words.parts(patient.state.choice) : [])]
      toast.success(t("toast"), { description: <bdi>{patient.words.cap(patient.words.join(to))}</bdi> })
      onDone(data, messages ? { language: lang, copies, messages } : undefined)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && (e.status === 409 || e.status === 404)) onOpenChange(false)
      onFailed(e, () => void send())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !busy && onOpenChange(open)}
      title={t("title")}
      description={<bdi>{`${name(p.patient)} · ${ltrRun(p.no)}`}</bdi>}
      icon="send-2"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void send()} disabled={!ready}>
          {t("confirm")}
        </Button>
      }
    >
      <PatientBlock patient={patient} />
      {messagesOn && (
        <SwitchRow label={t("doctor")} hint={[p.doctor && name(p.doctor), !page.doctor_inbox && tav("notAvailable")].filter(Boolean).join(" · ")} checked={doctor} onCheckedChange={setDoctor} disabled={!page.doctor_inbox} />
      )}
      {p.payer && (
        <Notice tone="info">
          <bdi>{name(p.payer)}</bdi> · {tav("thirdParty")}
        </Notice>
      )}
      <Field label={t("lang")}>
        {(f) => (
          <Select value={lang} onValueChange={(v) => setLang(v as ApiPhysioReportLanguage)}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGS.map((k) => (
                <SelectItem key={k} value={k}>
                  {t(`langOpt.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </ResponsiveDialog>
  )
}

/** Overlay · Add addendum: a correction of a signed report, with its reason. The report stays as it was. */
export function ReportAddendumLive({ plan: p, report: r, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("records.addendum")
  const locale = useLocale() === "ar" ? "ar" : "en"
  const tr = useTranslations("physiotherapy.report")
  const [why, setWhy] = React.useState<ApiAddendumReason | "">("")
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const add = async () => {
    setTried(true)
    if (!why || !text.trim() || busy || r.id === null) return
    setBusy(true)
    try {
      const { data } = await addPhysioReportAddendum(r.id, { reason: why, text: text.trim(), locale })
      onOpenChange(false)
      onDone(data)
      toast.success(t("toast"), { description: tr("addendumDone") })
    } catch (e) {
      setBusy(false)
      onFailed(e, () => void add())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !busy && onOpenChange(open)}
      title={tr("addendum")}
      description={<bdi>{tr("reportNo", { no: ltrRun(p.no), n: r.session, of: r.of })}</bdi>}
      icon="edit-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void add()} disabled={busy}>
          {tr("addendum")}
        </Button>
      }
    >
      <Field label={t("why")} required error={tried && !why ? t("whyError") : undefined}>
        {(f) => (
          <Select value={why} onValueChange={(v) => setWhy(v as ApiAddendumReason)}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue placeholder={t("whyPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {ADDENDUM_REASONS.map((k) => (
                <SelectItem key={k} value={k}>
                  {t(`reasons.${k}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("text")} required error={tried && !text.trim() ? t("textError") : undefined}>
        {(f) => <Textarea {...f} rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("textPlaceholder")} />}
      </Field>
    </ResponsiveDialog>
  )
}
