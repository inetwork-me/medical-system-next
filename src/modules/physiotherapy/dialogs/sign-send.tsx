"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { MEASURES, PLANNED_MEASURES } from "../data"
import { reportDue, sendReport, signReport } from "../machine"
import { Notice, TrendChip, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { applyPlan, putReport, usePlans, useReports } from "../store"
import { usePtText } from "../text"
import type { MeasureGroup, ReportTarget, Trend } from "../types"

const GROUPS: MeasureGroup[] = ["rom", "strength", "function"]
const RANK: Trend[] = ["above", "below", "improving", "on"]
/** A group's headline trend: the worst of its measures. */
export const groupTrend = (list: { trend: Trend }[]) => RANK.find((r) => list.some((m) => m.trend === r)) ?? "on"

/** Who the report goes to: the referring doctor, the insurer (while Billing is on) and, optionally, the patient app. */
export function useTargets(planId: string) {
  const p = usePlans().find((x) => x.id === planId)
  return (app: boolean): ReportTarget[] => ["doctor", ...(p?.insurer && isModuleEnabled("billing") ? (["insurer"] as const) : []), ...(app ? (["patient"] as const) : [])]
}

/**
 * Overlay · Sign and send the progress report?: the measures below goal (warning), one row per measure group with its
 * trend, "Show in the patient app now", an optional note. Signing clears the plan's report flag until the next N
 * sessions and sends it to the referring doctor, the insurer and the patient app ("report-signed" toast).
 */
export function SignSendDialog({ planId, onOpenChange }: { planId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.sign")
  const tg = useTranslations("physiotherapy.group")
  const { b, doctorName } = usePtText()
  const p = usePlans().find((x) => x.id === planId)
  const r = useReports()[planId]
  const targets = useTargets(planId)
  const [app, setApp] = React.useState(true)
  const [note, setNote] = React.useState("")
  if (!p || !r) return null
  const measures = MEASURES[p.id] ?? []
  const below = measures.filter((m) => m.trend === "below" || m.trend === "above").length
  const planned = PLANNED_MEASURES[p.id] ?? []
  const insurer = p.insurer && isModuleEnabled("billing") ? b(p.insurer) : null

  const sign = () => {
    if (reportDue(p)) applyPlan(p.id, signReport)
    const to = targets(app)
    putReport(sendReport({ ...r, atSession: p.sessionsUsed }, to, note.trim() || undefined))
    onOpenChange(false)
    const names = [doctorName(p.referral.doctorId), ...(insurer ? [insurer] : []), ...(app ? [t("app")] : [])]
    toast.success(t("toast"), { description: <bdi>{t("toastText", { list: names.join(t("and")) })}</bdi> })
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
        <Button onClick={sign} disabled={!ptCan("sign")}>
          {t("confirm")}
        </Button>
      }
    >
      {below > 0 && (
        <Notice tone="warning">
          <bdi>{insurer && p.approvedSessions !== undefined ? t("warn", { n: below, payer: insurer, from: p.sessionsUsed + 1, to: p.sessionsPlanned }) : t("warnShort", { n: below })}</bdi>
        </Notice>
      )}
      <ul className="flex flex-col overflow-hidden rounded-lg border">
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
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{t("showApp")}</span>
          <span className="text-xs text-muted-foreground">{t("notify", { name: b(p.patient.name).split(" ")[0] })}</span>
        </span>
        <Switch checked={app} onCheckedChange={setApp} aria-label={t("showApp")} />
      </label>
      <Field label={t("note")}>{(f) => <Textarea {...f} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={r.request ? t("noteHint", { n: r.request.extraSessions, w: r.request.perWeek }) : undefined} />}</Field>
    </ResponsiveDialog>
  )
}
