"use client"

import * as React from "react"

import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { Combobox, DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HC_PATIENTS, HC_TODAY, SERVICES, patientOf } from "../data"
import { useLive } from "../live"
import { ltrRun } from "../parts"
import { suggestFor, unitPos } from "../plan"
import { hm, suggested } from "../rules"
import { useNotify, useVia } from "../notify"
import { addRequest, useUnits, useVisits } from "../store"
import { useHc } from "../text"
import type { Priority } from "../types"

const WINDOWS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00"].map((f) => ({ from: hm(f), to: hm(f) + 60 }))
const PRIORITIES: Priority[] = ["routine", "high", "urgent"]

/**
 * Overlay · New home care request (call centre or the desk; Figma 600 / mobile sheet): Patient (search) · Service +
 * Priority · Visit date (system date field, Hijri first) + Window · Address (from the patient record, pin on the map) ·
 * Needs on board (from the service) · "The patient gets the time window now and the tracking link when the ambulance leaves."
 */
export function NewRequestDialog({ onOpenChange, onCreated }: { onOpenChange: (open: boolean) => void; onCreated?: (id: string) => void }) {
  const { t, b, needs, win } = useHc()
  const visits = useVisits()
  const units = useUnits()
  const live = useLive()
  const notify = useNotify()
  const via = useVia()
  const [patientId, setPatientId] = React.useState<string>()
  const [serviceId, setServiceId] = React.useState<string>()
  const [priority, setPriority] = React.useState<Priority>("routine")
  const [date, setDate] = React.useState<Date | undefined>(() => new Date(`${HC_TODAY}T12:00:00`))
  const [winIdx, setWinIdx] = React.useState(7)
  const [needsOf, setNeedsOf] = React.useState<string>()
  const [tried, setTried] = React.useState(false)
  const p = patientId ? patientOf(patientId) : undefined
  const service = SERVICES.find((s) => s.id === serviceId)
  const preset = SERVICES.find((s) => s.id === (needsOf ?? serviceId))
  const today = new Date(`${HC_TODAY}T00:00:00`)

  const create = () => {
    setTried(true)
    if (!p || !service || !date) return
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
    const v = {
      patientId: p.id,
      service: service.name,
      needs: preset?.needs ?? service.needs,
      duration: service.duration,
      area: p.area,
      window: WINDOWS[winIdx],
      priority,
      source: "callCentre" as const,
      date: iso,
      requestedAt: Math.floor(live.now),
    }
    const id = addRequest(v)
    // The patient (or guardian) gets the time window now, by their channel — never app-only, no name or service in it.
    const sent = notify({ ...v, id, status: "waiting" }, "request", v.window.from, { at: Math.floor(live.now) })
    const later = iso > HC_TODAY
    const best = later ? undefined : suggested(suggestFor(v, units, visits, Math.floor(live.now), (u) => unitPos(u, visits, live.fixes[u.id] ?? undefined)))
    const told = t("newRequest.told", { via: via(sent) })
    toast.success(t("newRequest.done"), {
      description: <bdi>{[best ? t("newRequest.doneText", { name: b(p.name), unit: ltrRun(best.unitId) }) : later ? t("newRequest.doneLater", { name: b(p.name) }) : b(p.name), told].join(" · ")}</bdi>,
    })
    onCreated?.(id)
    onOpenChange(false)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="add"
      width="sm:max-w-150"
      title={t("newRequest.title")}
      description={t("newRequest.text")}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={create} data-flow="hc-nr-create">
          {t("newRequest.confirm")}
        </Button>
      }
    >
      <div data-flow="hc-nr-patient">
        <Field label={t("newRequest.patient")} required error={tried && !p ? t("newRequest.patientError") : undefined}>
          {(c) => (
            <Combobox
              {...c}
              options={HC_PATIENTS.map((x) => ({ value: x.id, label: `${b(x.name)} · ${t("mrn", { no: ltrRun(x.mrn) })}` }))}
              value={patientId}
              onChange={setPatientId}
              placeholder={t("newRequest.patientPh")}
              searchPlaceholder={t("newRequest.patientSearch")}
              emptyText={t("newRequest.patientNone")}
            />
          )}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("newRequest.service")} required error={tried && !service ? t("newRequest.serviceError") : undefined}>
          {(c) => (
            <Select
              value={serviceId}
              onValueChange={(x) => {
                setServiceId(x)
                setNeedsOf(undefined)
              }}
            >
              <SelectTrigger {...c} data-flow="hc-nr-service" className="w-full min-w-0">
                <SelectValue placeholder={t("newRequest.servicePh")} />
              </SelectTrigger>
              <SelectContent>
                {SERVICES.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {b(s.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("newRequest.priority")}>
          {(c) => (
            <Select value={priority} onValueChange={(x) => setPriority(x as Priority)}>
              <SelectTrigger {...c} data-flow="hc-nr-priority" className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((x) => (
                  <SelectItem key={x} value={x}>
                    {t(`priority.${x}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <div data-flow="hc-nr-when" className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={t("newRequest.date")}>{(c) => <DatePicker {...c} value={date} onChange={setDate} min={today} placeholder={t("newRequest.datePh")} />}</Field>
        <Field label={t("newRequest.window")}>
          {(c) => (
            <Select value={String(winIdx)} onValueChange={(x) => setWinIdx(Number(x))}>
              <SelectTrigger {...c} className="w-full min-w-0">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <Icon name="clock" size={18} className="text-muted-foreground" />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent>
                {WINDOWS.map((w, i) => (
                  <SelectItem key={i} value={String(i)}>
                    <bdi dir="ltr">{win(w)}</bdi>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("newRequest.address")} required helper={p ? t("newRequest.addressHint") : undefined}>
        <Input readOnly data-flow="hc-nr-address" value={p ? b(p.address) : ""} placeholder={t("newRequest.addressPh")} startIcon={<Icon name="location" size={18} className="shrink-0 text-muted-foreground" />} />
      </Field>
      <Field label={t("newRequest.needs")}>
        {(c) => (
          <Select value={preset ? SERVICES.find((s) => needs(s.needs) === needs(preset.needs))!.id : ""} onValueChange={setNeedsOf} disabled={!service}>
            <SelectTrigger {...c} data-flow="hc-nr-needs" className="w-full min-w-0">
              <SelectValue placeholder={t("newRequest.needsPh")} />
            </SelectTrigger>
            <SelectContent>
              {SERVICES.filter((s, i, a) => a.findIndex((x) => needs(x.needs) === needs(s.needs)) === i).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {needs(s.needs)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <p className="flex items-start gap-2.5 rounded-lg bg-info-soft p-3 text-xs text-info-soft-foreground">
        <Icon name="info-circle" size={18} className="mt-px shrink-0" />
        <span>{t("newRequest.notice")}</span>
      </p>
    </ResponsiveDialog>
  )
}
