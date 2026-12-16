"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { isModuleEnabled } from "@/lib/modules"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { timeOf } from "../data"
import { markMissed, nextFreeSlot } from "../machine"
import { ltrRun } from "../parts"
import { ptCan } from "../roles"
import { applySession, usePlans, useSessions } from "../store"
import { usePtText } from "../text"
import type { MissReason } from "../types"

export const MISS_REASONS: MissReason[] = ["forgot", "pain", "transport", "work", "insurance"]

/**
 * Overlay · Mark as missed: the reason (forgot, pain flare, transport, work or school, insurance not approved), offer
 * the next free slot (an SMS goes out while Messages is on) and tell the referring doctor. Swaps to "marked-missed".
 */
export function MarkMissedDialog({ sessionId, reason: initial, onOpenChange, onDone }: { sessionId: string; reason?: MissReason; onOpenChange: (open: boolean) => void; onDone?: () => void }) {
  const t = useTranslations("physiotherapy.missed")
  const { b, doctorName } = usePtText()
  const dates = useDates()
  const s = useSessions().find((x) => x.id === sessionId)
  const p = usePlans().find((x) => x.id === s?.planId)
  const [reason, setReason] = React.useState<MissReason>(initial ?? "forgot")
  const [offer, setOffer] = React.useState(true)
  const [tell, setTell] = React.useState(false)
  if (!s || !p) return null
  const slot = nextFreeSlot()
  const sms = isModuleEnabled("messages")
  const save = () => {
    const step = applySession(s.id, (x) => markMissed(x, reason, offer ? slot : undefined, tell))
    if (!step.ok) return
    onOpenChange(false)
    onDone?.()
    toast.success(t("toast"), { description: offer ? (sms ? t("toastText") : t("toastNoSms")) : tell ? t("toastDoctor", { doctor: doctorName(p.referral.doctorId) }) : undefined })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={<bdi>{t("text", { no: ltrRun(p.id), name: b(p.patient.name), time: timeOf(s.start) })}</bdi>}
      icon="calendar-remove"
      tone="destructive"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={save} disabled={!ptCan("checkIn")}>
          {t("confirm")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t(p.patient.sex === "female" ? "whyF" : "whyM")}</p>
      <Field label={t("reason")}>
        {(f) => (
          <Select value={reason} onValueChange={(v) => setReason(v as MissReason)}>
            <SelectTrigger {...f} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MISS_REASONS.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`reasons.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={offer} onCheckedChange={(v) => setOffer(v === true)} />
        <bdi>{t(p.patient.sex === "female" ? "offerF" : "offerM", { slot: `${dates.weekdayLong(slot)} ${timeOf(slot)}` })}</bdi>
      </label>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={tell} onCheckedChange={(v) => setTell(v === true)} />
        {t("tell")}
      </label>
    </ResponsiveDialog>
  )
}
