"use client"

import * as React from "react"

import { SendToPatient, useSendToPatient } from "@/components/ds/send-to-patient"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { patientOf } from "../data"
import { useLive } from "../live"
import { reachOfPatient, useNotify, useVia } from "../notify"
import { ltrRun } from "../parts"
import { etaNow, unitPos } from "../plan"
import { useUnits, useVisits } from "../store"
import { useHc } from "../text"

/**
 * Overlay · Send the tracking link (Figma 560 / mobile sheet): the shared Send-to-patient block (v15.4) with Printed
 * disabled ("Printed isn't available for live tracking"), "Link stops" fixed to "When the visit ends", Send to prefilled
 * from the record (the guardian for a child), "Also show it in the Nabdi app", WhatsApp by default, else SMS. The message
 * is the time, the link and the hospital phone — never the name, the diagnosis or the service. Home care's own notify
 * sends it (WhatsApp → SMS on any failure) and logs it on the visit and in the audit log.
 */
export function SendLinkDialog({ visitId, onOpenChange }: { visitId: string; onOpenChange: (open: boolean) => void }) {
  const { t, name, first, time } = useHc()
  const visits = useVisits()
  const units = useUnits()
  const live = useLive()
  const notify = useNotify()
  const via = useVia()
  const v = visits.find((x) => x.id === visitId)!
  const unit = units.find((u) => u.id === v.ambulanceId)
  const r = reachOfPatient(patientOf(v.patientId)!)
  const fix = unit ? live.fixes[unit.id] : undefined
  const eta = unit ? (etaNow(unit, v, live.now, unitPos(unit, visits, fix ?? undefined), !!fix) ?? v.etaAt) : v.etaAt
  const state = useSendToPatient(r, { prefer: "whatsapp", exclude: ["printed"] })
  const c = state.choice
  const ok = state.valid && c.channel !== "printed"

  const send = () => {
    state.setTried(true)
    if (!ok || eta === undefined || c.channel === "printed") return
    notify(v, "link", eta, { channel: c.channel, to: c.to, app: c.app && r.app, at: Math.floor(live.now) })
    toast.success(t("send.done", { name: first(v) }), { description: <bdi>{t("send.doneText", { via: via({ channel: c.channel, app: c.app && r.app }) })}</bdi> })
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="routing-2"
      width="sm:max-w-140"
      title={t("send.title")}
      description={<bdi>{[name(v), ...(unit ? [ltrRun(unit.id)] : []), ...(eta !== undefined ? [t("send.arriving", { time: ltrRun(time(eta)) })] : [])].join(" · ")}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={send} disabled={!ok} data-flow="hc-sl-send">
          <Icon name="routing-2" size={20} />
          {t("send.confirm")}
        </Button>
      }
    >
      <SendToPatient
        state={state}
        flow="hc-sl"
        disabled={{ printed: t("send.noPrinted") }}
        expiryLabel={t("send.stops")}
        fixedExpiry={t("send.whenEnds")}
        passwordSms={false}
        notice={(ch) => (ch === "printed" ? t("send.noPrinted") : t(`send.notice.${ch}`))}
      />
    </ResponsiveDialog>
  )
}
