"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useDeliver, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { reachOf } from "@/lib/patient-reach"
import { sendEvent } from "@/lib/patient-send"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PT_NOW } from "../data"
import { sendReport } from "../machine"
import { ltrRun } from "../parts"
import { ptCan } from "../roles"
import { putReport, usePlans, useReports } from "../store"
import { usePtText } from "../text"
import type { PlanOfCare, ProgressReport } from "../types"

/**
 * Overlay · Send report: the "Send to the patient" block (v15.4: SMS · WhatsApp · Email · Printed + the Nabdi app),
 * the referring doctor's inbox and the report language. Swaps to the "report-sent" toast built from what was used.
 */
export function SendReportDialog({ planId, onOpenChange }: { planId: string; onOpenChange: (open: boolean) => void }) {
  const p = usePlans().find((x) => x.id === planId)
  const r = useReports()[planId]
  return p && r ? <SendReportForm p={p} r={r} onOpenChange={onOpenChange} /> : null
}

function SendReportForm({ p, r, onOpenChange }: { p: PlanOfCare; r: ProgressReport; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.send")
  const { b, doctorName } = usePtText()
  const [doctor, setDoctor] = React.useState(true)
  const [lang, setLang] = React.useState("both")
  const reach = React.useMemo(() => reachOf(p.patient), [p.patient])
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const deliverIt = useDeliver()
  const id = React.useId()
  const send = () => {
    patient.setTried(true)
    if (!patient.valid) return
    const c = patient.choice
    putReport(sendReport(r, ["patient", ...(doctor ? (["doctor"] as const) : [])], undefined, PT_NOW, sendEvent(c, PT_NOW, r.signedBy)))
    deliverIt(c, reach, { no: p.id, where: "physiotherapy" })
    onOpenChange(false)
    toast.success(t("toast"), { description: <bdi>{words.cap(words.join([...(doctor ? [doctorName(p.referral.doctorId)] : []), ...words.parts(c)]))}</bdi> })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{`${b(p.patient.name)} · ${ltrRun(p.id)}`}</bdi>}
      icon="send-2"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={send} disabled={!patient.valid || !ptCan("send")}>
          {t("confirm")}
        </Button>
      }
    >
      <SendToPatient state={patient} />
      <div className="flex items-center gap-3 rounded-lg border p-3">
        <label htmlFor={`${id}-doc`} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
          <span className="text-sm font-medium">{t("doctor")}</span>
          <span className="text-xs text-muted-foreground">{doctorName(p.referral.doctorId)}</span>
        </label>
        <Switch id={`${id}-doc`} checked={doctor} onCheckedChange={setDoctor} />
      </div>
      <Field label={t("lang")}>
        {(f) => (
          <Select value={lang} onValueChange={setLang}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["both", "ar", "en"] as const).map((k) => (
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
