"use client"

import * as React from "react"

import { Field } from "@/components/ds/field"
import { toast } from "@/components/ds/toast"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { patientOf } from "../data"
import { useLive } from "../live"
import { reachOfPatient, useNotify, useVia } from "../notify"
import { ltrRun } from "../parts"
import { cancelVisit, useVisits } from "../store"
import { useHc } from "../text"
import type { Bi } from "../types"

/** Why a visit is cancelled (kept on the visit and shown in History). */
const REASONS: { id: string; text: Bi }[] = [
  { id: "asked", text: { en: "Patient asked to cancel", ar: "المريض طلب الإلغاء" } },
  { id: "clinic", text: { en: "Patient went to the clinic", ar: "المريض راح العيادة" } },
  { id: "admitted", text: { en: "Patient was admitted to hospital", ar: "المريض انتوّم بالمستشفى" } },
  { id: "noUnit", text: { en: "No unit with the kit in the window", ar: "ما فيه سيارة فيها المعدات بالوقت" } },
  { id: "twice", text: { en: "Booked twice", ar: "الطلب مكرر" } },
]

/**
 * Overlay · Cancel a visit (v17.1 gap fill; the Assign dialog pattern): only a visit that hasn't started (waiting or
 * assigned). Reason (required) · "Tell the patient / guardian it's cancelled" (their channel + the Nabdi app; no name,
 * service or reason in the message). The visit leaves the ambulance's list and shows in History as cancelled.
 */
export function CancelDialog({ visitId, onOpenChange }: { visitId: string; onOpenChange: (open: boolean) => void }) {
  const { t, b, name, age, win } = useHc()
  const visits = useVisits()
  const live = useLive()
  const notify = useNotify()
  const via = useVia()
  const v = visits.find((x) => x.id === visitId)!
  const p = patientOf(v.patientId)!
  const child = !!p.guardian
  const r = reachOfPatient(p)
  const [reason, setReason] = React.useState<string>()
  const [tell, setTell] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const id = React.useId()

  const confirm = () => {
    setTried(true)
    const why = REASONS.find((x) => x.id === reason)
    if (!why) return
    const now = Math.floor(live.now)
    const sent = tell ? notify(v, "cancel", v.window.from, { store: false, at: now }) : undefined
    cancelVisit(v.id, why.text, sent)
    toast.success(<bdi>{t("cancelVisit.done", { name: name(v) })}</bdi>, {
      description: <bdi>{[b(why.text), sent ? t(child ? "cancelVisit.toldGuardian" : "cancelVisit.told", { via: via(sent) }) : t("cancelVisit.notTold")].join(" · ")}</bdi>,
    })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="close-circle"
      tone="destructive"
      width="sm:max-w-130"
      title={t("cancelVisit.title")}
      description={<bdi>{[`${name(v)} · ${age(v)}`, b(v.service), ltrRun(win(v.window)), ...(v.ambulanceId ? [ltrRun(v.ambulanceId)] : [])].join(" · ")}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancelVisit.keep")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={confirm} data-flow="hc-cx-confirm">
          {t("cancelVisit.confirm")}
        </Button>
      }
    >
      <Field label={t("cancelVisit.reason")} required error={tried && !reason ? t("cancelVisit.reasonError") : undefined}>
        {(c) => (
          <Select value={reason} onValueChange={setReason}>
            <SelectTrigger {...c} data-flow="hc-cx-reason" className="w-full min-w-0">
              <SelectValue placeholder={t("cancelVisit.reasonPh")} />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {b(x.text)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <label htmlFor={`${id}-tell`} data-flow="hc-cx-tell" className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
        <Checkbox id={`${id}-tell`} checked={tell} onCheckedChange={(x) => setTell(x === true)} className="mt-0.5" />
        <span className="flex flex-col gap-0.5">
          <span>{t(child ? "cancelVisit.tellGuardian" : "cancelVisit.tellPatient")}</span>
          <span className="text-xs text-muted-foreground">
            <bdi>{[...(child ? [b(p.guardian!.name)] : []), ...(r.app ? [t("via.appShort")] : []), t("cancelVisit.tellText")].join(" · ")}</bdi>
          </span>
        </span>
      </label>
      {v.ambulanceId && (
        <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
          <bdi>{t("cancelVisit.unitNote", { unit: ltrRun(v.ambulanceId) })}</bdi>
        </p>
      )}
    </ResponsiveDialog>
  )
}
