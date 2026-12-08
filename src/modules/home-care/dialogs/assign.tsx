"use client"

import * as React from "react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BASES, patientOf } from "../data"
import { ambulanceHref } from "../href"
import { useLive } from "../live"
import { reachOfPatient, useNotify, useVia } from "../notify"
import { Latin, ltrRun } from "../parts"
import { queueOf, stopOf, suggestFor, unitPos } from "../plan"
import { isDelayed, isOpen, isCurrent, schedule, type Suggestion } from "../rules"
import { assignVisit, useUnits, useVisits } from "../store"
import { useHc } from "../text"
import type { Ambulance, Visit } from "../types"
import { availability } from "@/lib/patient-send"

/**
 * Overlay · Assign an ambulance (Figma 600 / mobile sheet): the request line, "Needs: …", the units best first (the
 * suggested one "· recommended" with Best match; Delayed flagged; units missing a need or in maintenance disabled with the
 * reason), Order in the queue + Arrival window, and "Tell the guardian / patient the arrival time" (WhatsApp → SMS +
 * Nabdi app). The dispatcher always makes the final choice.
 */
export function AssignDialog({ visitId, onOpenChange }: { visitId: string; onOpenChange: (open: boolean) => void }) {
  const { t, b, name, age, needs, time, win, first } = useHc()
  const router = useRouter()
  const visits = useVisits()
  const units = useUnits()
  const live = useLive()
  const now = Math.floor(live.now)
  const notify = useNotify()
  const via = useVia()
  const v = visits.find((x) => x.id === visitId)!
  const p = patientOf(v.patientId)!
  const posOf = (u: Ambulance) => unitPos(u, visits, live.fixes[u.id] ?? undefined)

  const len = v.window.to - v.window.from
  const windows = [0, 60, 120].map((d) => ({ from: v.window.from + d, to: v.window.from + d + len })).filter((w) => w.to <= 22 * 60)
  const [winIdx, setWinIdx] = React.useState(0)
  const req = { ...v, window: windows[winIdx] }
  const list = suggestFor(req, units, visits, now, posOf)
  const best = list.find((s) => !s.disabled)
  const [unitId, setUnitId] = React.useState<string | undefined>(best?.unitId)
  const pick = list.find((s) => s.unitId === unitId)
  const unit = units.find((u) => u.id === unitId)
  const open = unit ? queueOf(unit, visits).filter(isOpen) : []
  const firstSlot = open.filter(isCurrent).length
  // The dispatcher's own place in the queue, for the unit it was picked on (another unit starts at its suggestion).
  const [order, setOrder] = React.useState<{ unit?: string; i: number }>()
  const at = order && order.unit === unitId ? order.i : (pick?.index ?? open.length)

  const plan = unit ? schedule([...open.slice(0, at).map(stopOf), { ...stopOf(req), status: "assigned" as const }, ...open.slice(at).map(stopOf)], { now, pos: posOf(unit), shiftEnd: unit.shift.to }) : []
  const eta = plan.find((x) => x.id === v.id)?.eta
  const r = reachOfPatient(p)
  const a = availability(r)
  const channel = !a.whatsapp ? "whatsapp" : "sms"
  const [tell, setTell] = React.useState(true)
  const id = React.useId()
  const child = !!p.guardian

  const assign = () => {
    if (!unit || !pick || pick.disabled || eta === undefined) return
    const assigned: Visit = { ...v, window: windows[winIdx], status: "assigned", ambulanceId: unit.id, etaAt: eta }
    const sent = tell ? notify(assigned, "assigned", eta, { store: false, at: now }) : undefined
    assignVisit(v.id, unit.id, at, windows[winIdx], eta, sent)
    toast.success(<bdi>{t("assign.done", { unit: ltrRun(unit.id), name: name(v) })}</bdi>, {
      description: <bdi>{tell && sent ? t(child ? "assign.doneToldGuardian" : "assign.doneTold", { time: ltrRun(time(eta)), via: via(sent) }) : t("assign.doneNotTold", { time: ltrRun(time(eta)) })}</bdi>,
      action: { label: t("assign.track"), onClick: () => router.push(ambulanceHref(unit.id)) },
    })
    onOpenChange(false)
  }

  const line = (s: Suggestion) => {
    const u = units.find((x) => x.id === s.unitId)!
    if (s.disabled?.reason === "maintenance") return t("assign.maintenance", { time: ltrRun(time(u.maintenance?.backAt)) })
    if (s.disabled?.reason === "missing") return `${t(`missing.${s.disabled.need}`)} · ${t("assign.cantDo", { service: b(v.service).toLowerCase() })}`
    const has = v.needs.find((n) => n !== "nurse" && n !== "glucoseMeter") ?? v.needs[0]
    const after = s.after ? visits.find((x) => x.id === s.after) : undefined
    const delayed = isDelayed(u, now)
    const where = delayed
      ? t("assign.delayed", { n: Math.floor(now - (u.stoppedSince ?? now)) })
      : s.free && u.state === "available"
        ? t("assign.atBase", { base: b(BASES.find((x) => x.id === u.base)?.name ?? BASES[0].name) })
        : after
          ? t("assign.arrivesAfter", { time: ltrRun(time(s.eta)), name: first(after) })
          : t("assign.arrives", { time: ltrRun(time(s.eta)) })
    const parts = [t(`has.${has}`), where, ...(delayed ? [] : [t("km", { n: s.km })]), s.free ? t("assign.free") : t("assign.left", { n: s.left })]
    if (!s.canArrive) parts.push(t("assign.cantArrive"))
    return parts.join(" · ")
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="ambulance"
      width="sm:max-w-150"
      title={t("assign.title")}
      description={<bdi>{[`${name(v)} · ${age(v)}`, b(v.service), b(v.area), win(windows[winIdx])].join(" · ")}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={assign} disabled={!pick || !!pick.disabled} data-flow="hc-as-confirm">
          <Icon name="tick-circle" size={20} />
          {t("assign.confirm", { unit: ltrRun(unitId ?? "") })}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t("assign.needs", { list: needs(v.needs).toLowerCase() })}</p>
      <RadioGroupPrimitive.Root value={unitId} onValueChange={setUnitId} aria-label={t("assign.units")} className="flex flex-col gap-2" data-flow="hc-as-units">
        {list.map((s) => {
          const u = units.find((x) => x.id === s.unitId)!
          const isBest = s.unitId === best?.unitId
          return (
            <RadioGroupPrimitive.Item
              key={s.unitId}
              value={s.unitId}
              disabled={!!s.disabled}
              className="group/radio flex w-full cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-card p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-accent"
            >
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card group-data-[state=checked]/radio:border-primary group-data-[state=checked]/radio:bg-primary">
                <RadioGroupPrimitive.Indicator className="size-1.5 rounded-full bg-primary-foreground" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                    <Latin>{u.id}</Latin>
                    {isBest && ` · ${t("assign.recommended")}`}
                  </span>
                  {isBest ? <StatusBadge tone="success">{t("assign.best")}</StatusBadge> : !s.disabled && isDelayed(u, now) ? <StatusBadge tone="warning">{t("unitStatus.delayed")}</StatusBadge> : null}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{line(s)}</bdi>
                </span>
              </span>
            </RadioGroupPrimitive.Item>
          )
        })}
      </RadioGroupPrimitive.Root>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={`${id}-order`}>{t("assign.order")}</Label>
          <Select value={String(at)} onValueChange={(x) => setOrder({ unit: unitId, i: Number(x) })} disabled={!unit}>
            <SelectTrigger id={`${id}-order`} data-flow="hc-as-order" className="w-full min-w-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Array.from({ length: open.length - firstSlot + 1 }, (_, k) => k + firstSlot).map((i) => (
                <SelectItem key={i} value={String(i)}>
                  {i === 0 ? t("assign.first") : t("assign.after", { name: name(open[i - 1]), n: i + 1 })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <Label htmlFor={`${id}-win`}>{t("assign.window")}</Label>
          <Select value={String(winIdx)} onValueChange={(x) => setWinIdx(Number(x))}>
            <SelectTrigger id={`${id}-win`} data-flow="hc-as-window" className="w-full min-w-0">
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <Icon name="clock" size={18} className="text-muted-foreground" />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {windows.map((w, i) => (
                <SelectItem key={i} value={String(i)}>
                  <Latin>{win(w)}</Latin>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <label htmlFor={`${id}-tell`} data-flow="hc-as-tell" className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
        <Checkbox id={`${id}-tell`} checked={tell} onCheckedChange={(x) => setTell(x === true)} className="mt-0.5" />
        <span className="flex flex-col gap-0.5">
          <span>{t(child ? "assign.tellGuardian" : "assign.tellPatient")}</span>
          <span className={cn("text-xs text-muted-foreground")}>
            <bdi>
              {[
                ...(child ? [b(p.guardian!.name)] : []),
                `${t(`via.${channel}`)} ${ltrRun((channel === "whatsapp" ? r.whatsapp : r.mobile) ?? "")}`,
                ...(r.app ? [t("via.appShort")] : []),
              ].join(" · ")}
            </bdi>
          </span>
        </span>
      </label>
      {eta !== undefined && pick && !pick.disabled && (
        <p className="sr-only" aria-live="polite">
          {t("assign.arrives", { time: time(eta) })}
        </p>
      )}
      {unit === undefined && <p className="text-xs text-destructive">{t("assign.none", { list: list.map((s) => s.unitId).join(", ") })}</p>}
    </ResponsiveDialog>
  )
}
