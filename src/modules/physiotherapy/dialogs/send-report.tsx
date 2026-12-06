"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { sendReport } from "../machine"
import { Latin, ltrRun } from "../parts"
import { ptCan } from "../roles"
import { putReport, usePlans, useReports } from "../store"
import { usePtText } from "../text"

type Channel = "app" | "sms" | "email" | "doctor"
/** The patient's mobile on file (design: +966 55 218 4410). */
const phoneOf = (mrn: string) => `+966 55 ${mrn.slice(4, 7)} ${mrn.slice(-4)}`.replace("+966 55 155 5530", "+966 55 218 4410")

/**
 * Overlay · Send report: the patient app, an SMS with a secure link (while Messages is on), the PDF by email (no email
 * on file → off), the referring doctor's inbox, and the report language. Swaps to the "report-sent" toast.
 */
export function SendReportDialog({ planId, onOpenChange }: { planId: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("physiotherapy.send")
  const { b, doctorName } = usePtText()
  const p = usePlans().find((x) => x.id === planId)
  const r = useReports()[planId]
  const sms = isModuleEnabled("messages")
  const [on, setOn] = React.useState<Record<Channel, boolean>>({ app: true, sms, email: false, doctor: true })
  const [lang, setLang] = React.useState("both")
  if (!p || !r) return null
  const first = b(p.patient.name).split(" ")[0]
  const rows: { key: Channel; title: string; text: React.ReactNode; disabled?: boolean }[] = [
    { key: "app", title: t("app"), text: t("appText", { name: first }) },
    ...(sms ? [{ key: "sms" as const, title: t("sms"), text: <Latin>{phoneOf(p.patient.mrn)}</Latin> }] : []),
    { key: "email", title: t("email"), text: t("noEmail"), disabled: true },
    { key: "doctor", title: t("doctor"), text: doctorName(p.referral.doctorId) },
  ]
  const picked = rows.filter((x) => on[x.key] && !x.disabled).map((x) => x.key)
  const send = () => {
    putReport(sendReport(r, [...(on.app ? (["patient"] as const) : []), ...(on.doctor ? (["doctor"] as const) : [])]))
    onOpenChange(false)
    toast.success(t("toast"), { description: picked.map((k) => t(`short.${k}`)).join(t("and")) })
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
        <Button onClick={send} disabled={!picked.length || !ptCan("send")}>
          {t("confirm")}
        </Button>
      }
    >
      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {rows.map((x) => (
          <li key={x.key} className="border-b last:border-b-0">
            <label className={x.disabled ? "flex items-center gap-2.5 px-3 py-2.5 opacity-60" : "flex cursor-pointer items-center gap-2.5 px-3 py-2.5"}>
              <Checkbox checked={on[x.key] && !x.disabled} disabled={x.disabled} onCheckedChange={(v) => setOn((s) => ({ ...s, [x.key]: v === true }))} />
              <span className="flex min-w-0 flex-col">
                <span className="text-sm">{x.title}</span>
                <span className="text-xs text-muted-foreground">{x.text}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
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
