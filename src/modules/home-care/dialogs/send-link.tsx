"use client"

import * as React from "react"

import { availability, defaultChannel, validEmail, validPhone, type SendChannel } from "@/lib/patient-send"
import { Icon, type IconName } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { patientOf } from "../data"
import { useLive } from "../live"
import { reachOfPatient, useNotify, useVia } from "../notify"
import { ltrRun } from "../parts"
import { etaNow, unitPos } from "../plan"
import { useUnits, useVisits } from "../store"
import { useHc } from "../text"

const ORDER: SendChannel[] = ["sms", "whatsapp", "email", "printed"]
const ICON: Record<"sms" | "whatsapp" | "email", IconName> = { sms: "call", whatsapp: "message", email: "sms" }

/**
 * Overlay · Send the tracking link (Figma 560 / mobile sheet). The Send-to-patient block (v15.4) composed for live
 * tracking: SMS · WhatsApp · Email, Printed disabled ("Printed isn't available for live tracking"); "Link stops" fixed to
 * "When the visit ends"; Send to prefilled from the record (the guardian for a child); "Also show it in the Nabdi app";
 * WhatsApp by default, else SMS. The message is the time, the link and the hospital phone — never the diagnosis or service.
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
  const p = patientOf(v.patientId)!
  const r = reachOfPatient(p)
  const avail = availability(r)
  const eta = unit ? (etaNow(unit, v, live.now, unitPos(unit, visits, live.fixes[unit.id] ?? undefined)) ?? v.etaAt) : v.etaAt
  const start = defaultChannel(r, "whatsapp")
  const [channel, setChannel] = React.useState<"sms" | "whatsapp" | "email">(start === "printed" ? "sms" : start)
  const dest = (c: string) => (c === "whatsapp" ? (r.whatsapp ?? "") : c === "sms" ? (r.mobile ?? "") : (r.email ?? ""))
  const [to, setTo] = React.useState(dest(channel))
  const [app, setApp] = React.useState(r.app)
  const [tried, setTried] = React.useState(false)
  const id = React.useId()
  const valid = channel === "email" ? validEmail(to) : validPhone(to)
  const rel = channel === "email" ? undefined : p.guardian ? p.guardian.relation : { en: "patient", ar: "المريض" }
  const { b } = useHc()

  const send = () => {
    setTried(true)
    if (!valid || eta === undefined) return
    notify(v, "link", eta, { channel, to, app, at: Math.floor(live.now) })
    toast.success(t("send.done", { name: first(v) }), { description: <bdi>{t("send.doneText", { via: via({ channel, app }) })}</bdi> })
    onOpenChange(false)
  }

  const off = ORDER.filter((c) => c !== "printed" && avail[c]).map((c) => t(`send.unavailable.${avail[c]!}`))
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
        <Button onClick={send} disabled={!valid}>
          <Icon name="routing-2" size={20} />
          {t("send.confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <span id={`${id}-by`} className="text-xs font-medium text-foreground">
          {t("send.by")}
          <span aria-hidden className="ms-0.5 text-destructive">
            *
          </span>
        </span>
        <Segmented
          value={channel as SendChannel}
          onValueChange={(c) => {
            if (c === "printed") return
            setChannel(c)
            setTo(dest(c))
          }}
          aria-labelledby={`${id}-by`}
          options={ORDER.map((c) => ({
            value: c,
            label: t(`send.channel.${c}`),
            disabled: c === "printed" || !!avail[c],
            title: c === "printed" ? t("send.noPrinted") : avail[c] ? t(`send.unavailable.${avail[c]!}`) : undefined,
          }))}
        />
        {off.length > 0 && <span className="text-xs text-muted-foreground">{off.join(" · ")}</span>}
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-stops`}>{t("send.stops")}</Label>
            <Select value="end" disabled>
              <SelectTrigger id={`${id}-stops`} className="w-full min-w-0 disabled:opacity-100 disabled:bg-muted">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="end">{t("send.whenEnds")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-to`}>
              {t("send.to")}
              <span aria-hidden className="text-destructive">
                *
              </span>
            </Label>
            <Input
              id={`${id}-to`}
              dir="ltr"
              type={channel === "email" ? "email" : "tel"}
              inputMode={channel === "email" ? "email" : "tel"}
              autoComplete="off"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              onBlur={() => setTried(true)}
              aria-invalid={(tried && !valid) || undefined}
              startIcon={<Icon name={ICON[channel]} size={20} className="shrink-0 text-muted-foreground" />}
              end={rel ? <span className="shrink-0 text-sm whitespace-nowrap text-foreground">· {b(rel)}</span> : undefined}
            />
            {tried && !valid && <p className="text-xs text-destructive">{t(channel === "email" ? "send.emailError" : "send.phoneError")}</p>}
          </div>
        </div>
        <span className="text-xs text-muted-foreground">{t("send.noPrinted")}</span>
      </div>

      <label htmlFor={`${id}-app`} className={r.app ? "flex cursor-pointer items-start gap-2 text-sm text-foreground" : "flex cursor-not-allowed items-start gap-2 text-sm text-muted-foreground"}>
        <Checkbox id={`${id}-app`} checked={app && r.app} disabled={!r.app} onCheckedChange={(x) => setApp(x === true)} className="mt-0.5" />
        <span className="flex flex-col gap-0.5">
          <span>{t("send.app")}</span>
          <span className="text-xs text-muted-foreground">{r.app ? t(p.guardian ? "send.appGuardian" : "send.appPatient", { name: first(v) }) : t("send.noApp")}</span>
        </span>
      </label>

      <p className="flex items-start gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="mt-px shrink-0" />
        <span>{t(`send.notice.${channel}`)}</span>
      </p>
    </ResponsiveDialog>
  )
}
