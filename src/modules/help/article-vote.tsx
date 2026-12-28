"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { saveHelpAnswer, type ApiHelpAnswer, type ApiHelpArticle, type ApiHelpReason } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"
import { Textarea } from "@/components/ui/textarea"
import { both } from "./live"
import { Note, useHelpText } from "./parts"

/* ------------------------------------------------------------------ What was missing? */

const REASONS: { value: ApiHelpReason; key: "mismatch" | "missing" | "hard" | "notWhat" }[] = [
  { value: "mismatch", key: "mismatch" },
  { value: "missing", key: "missing" },
  { value: "hard", key: "hard" },
  { value: "not_what", key: "notWhat" },
]

/** A reason is always chosen; the text is optional. A failed save keeps the dialog and what was typed. */
export function MissingDialog({
  answer,
  title,
  note,
  save,
  onSaved,
  onOpenChange,
}: {
  answer: ApiHelpAnswer | null
  title: string
  /** Who reads the answer; our own team when left out. */
  note?: string
  save: (answer: { helpful: false; reason: ApiHelpReason; comment: string | null }) => Promise<ApiHelpAnswer>
  onSaved: (a: ApiHelpAnswer) => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations("help.dialog.feedback")
  const ta = useTranslations("help.actions")
  const [reason, setReason] = React.useState<ApiHelpReason>(answer?.reason ?? "mismatch")
  const [comment, setComment] = React.useState(answer?.comment ?? "")
  const [state, setState] = React.useState<"idle" | "saving" | "failed">("idle")
  const send = async () => {
    setState("saving")
    try {
      onSaved(await save({ helpful: false, reason, comment: comment.trim() || null }))
    } catch {
      setState("failed")
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="message-question"
      title={t("title")}
      description={title}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button loading={state === "saving"} onClick={send}>
          {t("send")}
        </Button>
      }
    >
      {state === "failed" && <Note tone="destructive">{t("failed")}</Note>}
      <RadioGroup value={reason} onValueChange={(v) => setReason(v as ApiHelpReason)} aria-label={t("title")} className="grid gap-2 sm:grid-cols-2">
        {REASONS.map((r) => (
          <RadioOption key={r.value} value={r.value} title={t(r.key)} />
        ))}
      </RadioGroup>
      <Field label={t("comment")} helper={t("noPatient")}>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("placeholder")} rows={3} maxLength={1000} />
      </Field>
      <Note>{note ?? t("note")}</Note>
    </ResponsiveDialog>
  )
}

/** "Was this helpful?" of an article, the same on its page and in the help panel: one answer a reader, and it can be changed. */
export function useArticleVote(a: ApiHelpArticle, onAnswer: (answer: ApiHelpAnswer) => void) {
  const tt = useTranslations("help.toast")
  const { b } = useHelpText()
  const [missing, setMissing] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const answered = (answer: ApiHelpAnswer, title: string, description: string) => {
    toast.success(a.my_answer ? tt("answerChanged") : title, a.my_answer ? undefined : { description })
    onAnswer(answer)
  }
  const yes = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await saveHelpAnswer(a.slug, { helpful: true })
      answered(res.data, tt("thanks"), tt("thanksText"))
    } catch {
      toast.error(tt("answerFailed"), { retry: () => void yes() })
    } finally {
      setSaving(false)
    }
  }
  const dialog = missing && (
    <MissingDialog
      answer={a.my_answer}
      title={b(both(a.title_en, a.title_ar))}
      save={(answer) => saveHelpAnswer(a.slug, answer).then((r) => r.data)}
      onOpenChange={setMissing}
      onSaved={(answer) => {
        setMissing(false)
        answered(answer, tt("feedback"), tt("feedbackText"))
      }}
    />
  )
  return { yes: () => void yes(), no: () => setMissing(true), dialog }
}
