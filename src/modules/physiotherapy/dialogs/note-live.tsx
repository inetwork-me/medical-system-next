"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ADDENDUM_REASONS, ApiError, addPhysioAddendum, returnPhysioNote, signPhysioNote, type ApiAddendumReason, type ApiPhysioNotePage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { PIN_LENGTH, validPinShape } from "@/modules/records/pin"
import { Notice } from "../parts"

type Props = {
  page: ApiPhysioNotePage
  onOpenChange: (open: boolean) => void
  onDone: (page: ApiPhysioNotePage) => void
  /** What a refused step does: a newer note, a rule, or no answer. */
  onFailed: (e: unknown, again: () => void) => void
}

/** Overlay · the signing PIN, when the clinic asks for it (D3): the texts of the visit note's window. */
export function SignNoteLive({ page, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("records.sign")
  const tn = useTranslations("physiotherapy.note")
  const [pin, setPin] = React.useState("")
  const [wrong, setWrong] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const sign = async () => {
    if (!validPinShape(pin) || busy) return
    setBusy(true)
    try {
      const { data } = await signPhysioNote(page.no, page.version, pin)
      onOpenChange(false)
      onDone(data)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.fieldErrors?.pin) {
        setWrong(true)
        return
      }
      if (e instanceof ApiError && e.status !== 0 && e.status < 500) onOpenChange(false)
      onFailed(e, () => void sign())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={tn("sign")}
      description={tn("title", { n: page.n })}
      icon="tick-circle"
      width="sm:max-w-110"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void sign()} disabled={!validPinShape(pin) || busy}>
          {busy ? t("signing") : tn("sign")}
        </Button>
      }
    >
      <Field label={t("pin")} required helper={t("pinHint", { n: PIN_LENGTH })} error={wrong ? t("pinWrong") : undefined}>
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
      <Notice tone="info">{t("info")}</Notice>
    </ResponsiveDialog>
  )
}

/** Overlay · Send back: one line for the therapist; the note is a draft again. */
export function SendBackLive({ page, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("physiotherapy.note")
  const tcm = useTranslations("common")
  const [text, setText] = React.useState("")
  const [busy, setBusy] = React.useState(false)

  const save = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    try {
      const { data } = await returnPhysioNote(page.no, page.version, text.trim())
      onOpenChange(false)
      onDone(data)
      toast.success(t("sentBack"), { description: t("sentBackText") })
    } catch (e) {
      setBusy(false)
      onFailed(e, () => void save())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("sendBack")}
      description={t("title", { n: page.n })}
      icon="edit-2"
      width="sm:max-w-110"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!text.trim() || busy}>
          {t("sendBack")}
        </Button>
      }
    >
      <Field label={t("sendBackWhy")} required helper={t("sendBackText")}>
        {(f) => <Input {...f} maxLength={255} value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
    </ResponsiveDialog>
  )
}

/** Overlay · Add addendum: the window of the visit note. The signed note stays as it was. */
export function AddendumLive({ page, onOpenChange, onDone, onFailed }: Props) {
  const t = useTranslations("records.addendum")
  const tn = useTranslations("physiotherapy.note")
  const [why, setWhy] = React.useState<ApiAddendumReason | "">("")
  const [text, setText] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const add = async () => {
    setTried(true)
    if (!why || !text.trim() || busy) return
    setBusy(true)
    try {
      const { data } = await addPhysioAddendum(page.no, { reason: why, text: text.trim() })
      onOpenChange(false)
      onDone(data)
      toast.success(t("toast"), { description: t("toastText") })
    } catch (e) {
      setBusy(false)
      onFailed(e, () => void add())
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={tn("title", { n: page.n })}
      icon="edit-2"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void add()} disabled={busy}>
          {tn("addendum")}
        </Button>
      }
    >
      <Field label={tn("addendumReason")} required error={tried && !why ? t("whyError") : undefined}>
        {(f) => (
          <Select value={why} onValueChange={(v) => setWhy(v as ApiAddendumReason)}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue placeholder={t("whyPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {ADDENDUM_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`reasons.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("text")} required error={tried && !text.trim() ? t("textError") : undefined}>
        {(f) => <Textarea {...f} rows={3} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("textPlaceholder")} />}
      </Field>
      <Notice tone="info">{t("info")}</Notice>
    </ResponsiveDialog>
  )
}
