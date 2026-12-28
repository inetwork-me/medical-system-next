"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiPhysioHandOver, ApiPhysioProgram } from "@/lib/api"
import { SELF, type Reach } from "@/lib/patient-reach"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { ltrRun } from "../parts"
import { useApiName, usePlanLive } from "../plan/frame-live"

/**
 * Overlay · Send the home program on the real API. The printed copy works: the hand-over is recorded and the copies open in the print window.
 * SMS, WhatsApp, email and the Nabdi app are shown switched off (D101).
 */
export function SendProgramLive({
  program,
  busy,
  onSend,
  onClose,
}: {
  program: ApiPhysioProgram
  busy: boolean
  onSend: (copies: number, handOver: ApiPhysioHandOver) => Promise<boolean>
  onClose: () => void
}) {
  const t = useTranslations("send")
  const name = useApiName()
  const { plan: p } = usePlanLive()
  // The API says whether the file has a mobile and an email, never which. Nothing is claimed about WhatsApp or the app.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: p.patient.name_en, ar: p.patient.name_ar },
    child: p.patient.age_months !== null && p.patient.age_months < 18 * 12,
    relation: SELF,
    mobile: program.reach.mobile ? "—" : undefined,
    whatsapp: program.reach.mobile ? "—" : undefined,
    waConsent: true,
    email: program.reach.email ? "—" : undefined,
    app: false,
  }))
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const canSend = patient.valid && !busy
  const first = program.items[0]

  const confirm = async () => {
    if (!canSend) return
    if (!(await onSend(patient.choice.copies, patient.choice.handOver))) return
    toast.success(t("program.toast"), { description: <bdi>{words.cap(words.join(words.parts(patient.choice)))}</bdi> })
    onClose()
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("program.title")}
      description={<bdi>{`${name(first)}${program.items.length > 1 ? ` ${ltrRun(`+${program.items.length - 1}`)}` : ""} · ${ltrRun(p.no)}`}</bdi>}
      icon="send-2"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={!canSend}>
          {t("confirm")}
        </Button>
      }
    >
      <SendToPatient state={patient} />
    </ResponsiveDialog>
  )
}
