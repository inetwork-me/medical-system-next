"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, releaseLabResults, type ApiOrderPage, type ApiOrderPageTest } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { SELF, type Reach } from "@/lib/patient-reach"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { riyadhTime } from "../worklist-source"
import { KvRow } from "./call-dialog"
import { countFlags, releaseParts, uncalledCriticals } from "./live"
import { useName } from "./use-live"

/**
 * Overlay · Validate & release on the real API (primary). Releases the submitted tests; the rest go later. While a critical value is not
 * called in, it says so, offers Log call and cannot release. A change over the limit of the analyte shows the warning of the entry form and
 * stops nothing (D187). Sending to the patient does not work yet: the block is shown switched off (D49, D101) and never stops the release.
 */
export function ReleaseLive({ order: o, mayCall, onClose, onLogCall, onSaved }: { order: ApiOrderPage; mayCall: boolean; onClose: () => void; onLogCall: () => void; onSaved: () => void }) {
  const t = useTranslations("labs.release")
  const te = useTranslations("labs.entry")
  const nameOf = useName()
  const dates = useDates()
  const [comment, setComment] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  // Only the name and the age: what is on the patient's file is not read here, so the block claims nothing about it.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: o.patient.name_en, ar: o.patient.name_ar },
    child: o.patient.age_months !== null && o.patient.age_months < 18 * 12,
    relation: SELF,
    waConsent: false,
    app: false,
  }))
  const patient = useSendToPatient(reach)

  const { ready, later, total } = releaseParts(o)
  const uncalled = uncalledCriticals(o)
  const all = countFlags(ready)
  const calledAt = ready
    .flatMap((x) => x.results.map((r) => r.called_at))
    .filter((x): x is string => !!x)
    .sort((a, z) => new Date(z).getTime() - new Date(a).getTime())[0]
  const flags = all.C || all.H ? t("flags", { c: all.C, h: all.H, both: String(!!all.C && !!all.H) }) : t("noFlags").replace(/\.$/, "")
  const info = calledAt && all.C ? t("info", { flags, time: riyadhTime(calledAt) }) : t("infoNoCall", { flags })
  const ok = ready.length > 0 && !uncalled.length && !saving

  const summary = (x: ApiOrderPageTest) => {
    const c = countFlags([x])
    const parts = [c.C && t("critical", { n: c.C }), c.H && t("high", { n: c.H }), c.L && t("low", { n: c.L })].filter(Boolean) as string[]
    const tone = c.C ? "text-destructive" : c.H ? "text-warning-soft-foreground" : c.L ? "text-info-soft-foreground" : "text-foreground"
    return { text: parts.length ? parts.join(" · ") : t("normal"), tone }
  }

  const confirm = async () => {
    if (!ok) return
    setSaving(true)
    try {
      await releaseLabResults(o.no, { tests: ready.map((x) => ({ code: x.code, resulted_at: x.resulted_at ?? "" })), in_patient_app: false, comment: comment.trim() || null })
      toast.success(t("toast"), { description: o.doctor ? <bdi>{nameOf(o.doctor)}</bdi> : undefined })
      onSaved()
    } catch (e) {
      setSaving(false)
      if (e instanceof ApiError && (e.status === 404 || (e.status === 422 && e.fieldErrors?.tests))) {
        toast.warning(t("changed"))
        return onSaved()
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{t("text", { no: o.no, ready: ready.length, total })}</bdi>}
      icon="tick-circle"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="lb-rl-save" onClick={() => void confirm()} disabled={!ok}>
          {t("confirm")}
        </Button>
      }
    >
      {!ready.length ? (
        <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">{t("nothing")}</p>
      ) : uncalled.length ? (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-destructive-soft p-3 text-xs font-medium text-destructive-soft-foreground sm:flex-row sm:items-center">
          <span className="flex min-w-0 flex-1 items-start gap-2">
            <Icon name="danger" size={18} className="shrink-0" />
            {t("blocked", { n: uncalled.length })}
          </span>
          {mayCall && (
            <Button variant="destructive" size="sm" onClick={onLogCall}>
              <Icon name="call-calling" size={20} />
              {t("logCall")}
            </Button>
          )}
        </div>
      ) : (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs font-medium text-info-soft-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          <bdi>{info}</bdi>
        </p>
      )}

      {ready.flatMap((x) =>
        x.results.map((r) => {
          if (!r.delta_pct) return null
          const said = { analyte: nameOf(r), dir: r.delta_pct > 0 ? "up" : "down", pct: Math.abs(r.delta_pct) }
          return (
            <p key={`${x.code}-${r.key}`} role="status" className="flex items-start gap-2 rounded-lg bg-warning-soft p-3 text-xs font-medium text-warning-soft-foreground">
              <Icon name="warning-2" size={18} className="shrink-0" />
              <bdi>{r.previous?.date ? te("delta", { ...said, date: dates.dayMonth(r.previous.date) }) : te("deltaNoDate", said)}</bdi>
            </p>
          )
        })
      )}

      {(ready.length > 0 || later.length > 0) && (
        <dl data-flow="lb-rl-summary" className="flex flex-col">
          {ready.map((x) => {
            const s = summary(x)
            return (
              <KvRow key={x.code} label={nameOf(x)} tone={s.tone}>
                {s.text}
              </KvRow>
            )
          })}
          {later.length > 0 && (
            <KvRow label={later.map(nameOf).join(" · ")} tone="text-muted-foreground">
              {t("later")}
            </KvRow>
          )}
        </dl>
      )}

      <SendToPatient state={patient} flow="lb-rl-send" switchedOff />
      <Field label={t("comment")}>{(p) => <Textarea {...p} data-flow="lb-rl-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
    </ResponsiveDialog>
  )
}
