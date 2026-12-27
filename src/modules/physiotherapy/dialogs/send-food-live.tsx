"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import type { ApiPhysioFoodPlan, ApiPhysioFoodVersion } from "@/lib/api"
import { SELF, type Reach } from "@/lib/patient-reach"
import type { HandOver } from "@/lib/patient-send"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { SendToPatient, useSendToPatient, useSendWords } from "@/components/ds/send-to-patient"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { fmt } from "../plan/food-text"
import { useApiName, usePlanLive } from "../plan/frame-live"

/**
 * Overlay · Send the signed food plan on the real API. The printed copy works: the hand-over is recorded and the copies open in the print window.
 * SMS, WhatsApp, email, the Nabdi app and the reminders before a meal wait for an outside service (D49, D101).
 */
export function SendFoodLive({
  food,
  reach: has,
  busy,
  onSend,
  onClose,
}: {
  food: ApiPhysioFoodVersion
  reach: ApiPhysioFoodPlan["reach"]
  busy: boolean
  onSend: (copies: number, handOver: HandOver) => Promise<boolean>
  onClose: () => void
}) {
  const t = useTranslations("send")
  const tf = useTranslations("physiotherapy.food")
  const ta = useTranslations("common.availability")
  const name = useApiName()
  const { plan: p } = usePlanLive()
  // The API says whether the file has a mobile and an email, never which. Nothing is claimed about WhatsApp or the app.
  const [reach] = React.useState<Reach>(() => ({
    name: { en: p.patient.name_en, ar: p.patient.name_ar },
    child: p.patient.age_months !== null && p.patient.age_months < 18 * 12,
    relation: SELF,
    mobile: has.mobile ? "—" : undefined,
    whatsapp: has.mobile ? "—" : undefined,
    waConsent: true,
    email: has.email ? "—" : undefined,
    app: false,
  }))
  const patient = useSendToPatient(reach)
  const words = useSendWords(reach)
  const canSend = patient.valid && !busy

  const confirm = async () => {
    if (!canSend) return
    if (!(await onSend(patient.choice.copies, patient.choice.handOver))) return
    toast.success(t("food.toast"), { description: <bdi>{words.cap(words.join(words.parts(patient.choice)))}</bdi> })
    onClose()
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t("food.title")}
      description={<bdi>{`${name(p.patient)} · ${tf("kcal", { n: fmt(food.kcal) })}`}</bdi>}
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
      <p className="text-xs text-muted-foreground" data-unavailable>
        {tf("sentText")} <span className="font-medium">{ta("thirdParty")}</span>
      </p>
    </ResponsiveDialog>
  )
}
