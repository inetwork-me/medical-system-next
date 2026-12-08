"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useDeliver, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent } from "@/lib/patient-send"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { MEASURES, PLANNED_MEASURES, PT_NOW } from "../data"
import { reportDue, sendReport, signReport } from "../machine"
import { Notice, TrendChip, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { applyPlan, putReport, usePlans, useReports } from "../store"
import { usePtText } from "../text"
import type { MeasureGroup, PlanOfCare, ProgressReport, ReportTarget, Trend } from "../types"

const GROUPS: MeasureGroup[] = ["rom", "strength", "function"]
const RANK: Trend[] = ["above", "below", "improving", "on"]
/** A group's headline trend: the worst of its measures. */
export const groupTrend = (list: { trend: Trend }[]) => RANK.find((r) => list.some((m) => m.trend === r)) ?? "on"

/** Who the report goes to: the referring doctor, the insurer (while Billing is on) and, optionally, the patient (a channel + the Nabdi app). */
export function useTargets(planId: string) {
  const p = usePlans().find((x) => x.id === planId)
  return (app: boolean): ReportTarget[] => ["doctor", ...(p?.insurer && isModuleEnabled("billing") ? (["insurer"] as const) : []), ...(app ? (["patient"] as const) : [])]
}

/**
 * Overlay · Sign and send the progress report?: the measures below goal (warning), one row per measure group with its
 * trend, the "Send to the patient" block (v15.4: SMS · WhatsApp · Email · Printed + the Nabdi app), an optional note.
 * Signing clears the plan's report flag until the next N sessions and sends it to the referring doctor, the insurer
 * and the patient ("report-signed" toast, built from the channel used).
 */
export function SignSendDialog({ planId, onOpenChange }: { planId: string; onOpenChange: (open: boolean) => void }) {
  const p = usePlans().find((x) => x.id === planId)
  const r = useReports()[planId]
  return p && r ? <SignSendForm p={p} r={r} onOpenChange={onOpenChange} /> : null
}

function SignSendForm({ p, r, onOpenChange }: { p: PlanOfCare; r: ProgressReport; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.sign")
  const tg = useTranslations("physiotherapy.group")
  const { b, doctorName } = usePtText()
  const targets = useTargets(p.id)
  const [note, setNote] = React.useState("")
  const reach = React.useMemo(() => reachOf(p.patient), [p.patient])
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const deliverIt = useDeliver()
  const measures = MEASURES[p.id] ?? []
  const below = measures.filter((m) => m.trend === "below" || m.trend === "above").length
  const planned = PLANNED_MEASURES[p.id] ?? []
  const insurer = p.insurer && isModuleEnabled("billing") ? b(p.insurer) : null

  const sign = () => {
    patient.setTried(true)
    if (!patient.valid) return
    const c = patient.choice
    if (reportDue(p)) applyPlan(p.id, signReport)
    putReport(sendReport({ ...r, atSession: p.sessionsUsed }, targets(true), note.trim() || undefined, undefined, sendEvent(c, PT_NOW, r.signedBy)))
    deliverIt(c, reach, { no: p.id, where: "physiotherapy" })
    onOpenChange(false)
    // "Dr. Majed Al-Shehri, WhatsApp and the Nabdi app" — «د. ماجد الشهري والواتساب وتطبيق نبضي».
    toast.success(t("toast"), { description: <bdi>{words.join([doctorName(p.referral.doctorId), ...(insurer ? [insurer] : []), ...words.parts(c)])}</bdi> })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(p.id), n: p.sessionsUsed, of: p.sessionsPlanned })}</bdi>}
      icon="document-text"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={sign} disabled={!ptCan("sign") || !patient.valid} data-flow="pt-sign-confirm">
          {t("confirm")}
        </Button>
      }
    >
      {below > 0 && (
        <Notice tone="warning">
          <bdi>{insurer && p.approvedSessions !== undefined ? t("warn", { n: below, payer: insurer, from: p.sessionsUsed + 1, to: p.sessionsPlanned }) : t("warnShort", { n: below })}</bdi>
        </Notice>
      )}
      <ul data-flow="pt-sign-trends" className="flex flex-col overflow-hidden rounded-lg border">
        {GROUPS.filter((g) => measures.some((m) => m.group === g)).map((g) => (
          <li key={g} className="flex items-center gap-3 border-b px-3 py-2.5 text-sm last:border-b-0">
            <span className="min-w-0 flex-1">{tg(g)}</span>
            <TrendChip trend={groupTrend(measures.filter((m) => m.group === g))} />
          </li>
        ))}
        {planned.length > 0 && (
          <li className="flex items-center gap-3 px-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1">{t("plannedTests")}</span>
            <span className="text-xs text-muted-foreground">{t("later")}</span>
          </li>
        )}
      </ul>
      <div data-flow="pt-sign-patient">
        <SendToPatient state={patient} />
      </div>
      <Field label={t("note")}>{(f) => <Textarea {...f} data-flow="pt-sign-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={r.request ? t("noteHint", { n: r.request.extraSessions, w: r.request.perWeek }) : undefined} />}</Field>
    </ResponsiveDialog>
  )
}
