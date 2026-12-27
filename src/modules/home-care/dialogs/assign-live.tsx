"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { ApiError, assignHomecareRequest, getHomecareRequestOptions, type ApiHomecareRequest, type ApiHomecareRequestOption, type ApiHomecareRequestOptions, type ApiHomecareRequestSlot } from "@/lib/api"
import { Unavailable } from "@/components/auth/parts"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HcNotice, Latin, ltrRun } from "../parts"
import { dayOf, hhmm, needKey, useHcLive, windowOf } from "../live-text"

const nextHour = (from: string) => `${String((Number(from.slice(0, 2)) + 1) % 24).padStart(2, "0")}:${from.slice(3)}`

/**
 * Assign an ambulance, or move the visit to another one: the ambulances in the order the server worked out, the place in the queue and the window.
 * Times are planned times. Another window than the patient asked needs the tick that the patient agreed.
 */
export function AssignLive({ row, onOpenChange, onSaved, onStale }: { row: ApiHomecareRequest; onOpenChange: (open: boolean) => void; onSaved: (row: ApiHomecareRequest) => void; onStale: () => void }) {
  const { t, tl, name, need, blockedBy, when, refusal } = useHcLive()
  const tc = useTranslations("common.actions")
  const id = React.useId()
  const own = hhmm(row.window_from)
  const [from, setFrom] = React.useState(own)
  const [res, setRes] = React.useState<{ from: string; data: ApiHomecareRequestOptions } | null>(null)
  const [phase, setPhase] = React.useState<"loading" | "ready" | "error">("loading")
  const [stopped, setStopped] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)
  const [picked, setPicked] = React.useState<number | null>(null)
  // The dispatcher's own place in the queue, for the ambulance it was picked on.
  const [order, setOrder] = React.useState<{ unit: number; place: number } | null>(null)
  const [agreed, setAgreed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const refuse = React.useEffectEvent((e: unknown) => refusal(e))

  React.useEffect(() => {
    const c = new AbortController()
    getHomecareRequestOptions(row.number, from === own ? null : from, c.signal).then(
      (data) => {
        if (c.signal.aborted) return
        setRes({ from, data })
        setPhase("ready")
      },
      (e) => {
        if (c.signal.aborted) return
        setStopped(refuse(e))
        setPhase("error")
      }
    )
    return () => c.abort()
  }, [row.number, from, own, tick])

  const list = res?.data.data ?? []
  const waiting = phase === "loading" || (phase === "ready" && res?.from !== from)
  // The own ambulance is only a choice again when its place changes, so a move starts at the best other one.
  const best = list.find((u) => u.recommended)
  const first = list.find((u) => !u.blocked && u.id !== row.unit?.id) ?? list.find((u) => !u.blocked)
  const unit = list.find((u) => u.id === picked && !u.blocked) ?? first
  const place = order && order.unit === unit?.id && unit.slots.some((s) => s.place === order.place) ? order.place : unit?.place
  const slot = unit?.slots.find((s) => s.place === place)
  const taken = row.status !== "assigned" && res?.data.meta.request.unit ? t("assign.taken", { unit: ltrRun(res.data.meta.request.unit.number) }) : null
  const moved = from !== own || row.date !== dayOf(new Date())

  const again = () => {
    setPhase("loading")
    setStopped(null)
    setTick((n) => n + 1)
  }
  const assign = async () => {
    if (!unit || !slot) return
    setFailed(null)
    if (moved && !agreed) {
      setFailed(tl("req.agreeFirst"))
      return
    }
    setBusy(true)
    try {
      const { data } = await assignHomecareRequest(row.number, { unit_id: unit.id, place: slot.place, from, agreed: agreed || undefined, version: row.version })
      onSaved(data)
      onOpenChange(false)
      toast.success(<bdi>{t("assign.done", { unit: ltrRun(data.unit?.number ?? unit.number), name: name(data.patient) })}</bdi>, {
        description: <bdi>{`${ltrRun(data.number)} · ${t("assign.doneNotTold", { time: data.planned_at ? when(data.planned_at) : "—" })}`}</bdi>,
      })
    } catch (e) {
      const why = refusal(e)
      setBusy(false)
      if (e instanceof ApiError && (e.reason === "homecare_already_assigned" || e.reason === "homecare_request_changed")) {
        toast.warning(why)
        onStale()
        onOpenChange(false)
        return
      }
      setFailed(why ?? tl("saveFailedText"))
      if (why) again()
    }
  }

  const line = (u: ApiHomecareRequestOption) => {
    if (u.blocked) return blockedBy(u.blocked)
    const s = u.slots.find((x) => x.place === (u.id === unit?.id ? place : u.place))
    const main = row.needs.find((n) => n !== "nurse" && n !== "glucose_meter") ?? row.needs[0]
    const time = s ? when(s.at) : "—"
    return [
      main && t(`has.${needKey(main)}`),
      !s?.after && u.status === "available" && t("assign.atBase", { base: u.base }),
      s?.after ? t("assign.arrivesAfter", { time, name: name(s.after).split(" ")[0] }) : t("assign.arrives", { time }),
      s?.same_area && t("assign.sameArea"),
      u.visits_left === 0 ? t("assign.free") : t("assign.left", { n: u.visits_left }),
      u.no_check && tl("req.notChecked"),
      s && !s.fits && t("assign.cantArrive"),
    ]
      .filter(Boolean)
      .join(" · ")
  }
  const placeText = (s: ApiHomecareRequestSlot) => (s.after ? t("assign.after", { name: name(s.after), n: s.place + 1 }) : t("assign.first"))

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="ambulance"
      width="sm:max-w-150"
      title={
        <>
          {t(row.status === "assigned" ? "requests.move" : "assign.title")} · <Latin>{row.number}</Latin>
        </>
      }
      description={<bdi>{[name(row.patient), row.patient.age !== null && t("age", { n: row.patient.age }), name(row.service), row.district, ltrRun(windowOf(row))].filter(Boolean).join(" · ")}</bdi>}
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void assign()} loading={busy} disabled={waiting || !!taken || phase === "error" || !unit || !slot?.fits}>
          <Icon name="tick-circle" size={20} />
          {unit ? t("assign.confirm", { unit: ltrRun(unit.number) }) : t("assign.button")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t("assign.needs", { list: row.needs.map((n) => need(n)).join(" · ") })}</p>
      {phase === "error" ? (
        <EmptyState
          icon="danger"
          title={stopped ?? tl("loadFailed")}
          description={stopped ? undefined : tl("loadFailedText")}
          className="py-8"
          actions={
            <Button variant="outline" size="sm" onClick={again}>
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : phase === "loading" ? (
        <div role="status" aria-label={tl("loading")}>
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon="ambulance" title={t("ambulances.emptyAll")} className="py-8" />
      ) : (
        <RadioGroupPrimitive.Root value={unit ? String(unit.id) : ""} onValueChange={(x) => setPicked(Number(x))} aria-label={t("assign.units")} aria-busy={waiting} className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {list.map((u) => {
            const isBest = u.id === best?.id
            return (
              <RadioGroupPrimitive.Item
                key={u.id}
                value={String(u.id)}
                disabled={!!u.blocked}
                className="group/radio flex w-full shrink-0 cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-card p-3 text-start transition-colors outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-accent"
              >
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-card group-data-[state=checked]/radio:border-primary group-data-[state=checked]/radio:bg-primary">
                  <RadioGroupPrimitive.Indicator className="size-1.5 rounded-full bg-primary-foreground" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm font-semibold text-foreground">
                      <Latin>{u.number}</Latin>
                      {isBest && ` · ${t("assign.recommended")}`}
                    </span>
                    {isBest ? <StatusBadge tone="success">{t("assign.best")}</StatusBadge> : !u.blocked && u.status === "delayed" ? <StatusBadge tone="warning">{t("unitStatus.delayed")}</StatusBadge> : null}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    <bdi>{line(u)}</bdi>
                  </span>
                </span>
              </RadioGroupPrimitive.Item>
            )
          })}
        </RadioGroupPrimitive.Root>
      )}

      {phase !== "error" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-order`}>{t("assign.order")}</Label>
            <Select value={place == null ? "" : String(place)} onValueChange={(x) => unit && setOrder({ unit: unit.id, place: Number(x) })} disabled={!unit}>
              <SelectTrigger id={`${id}-order`} className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(unit?.slots ?? []).map((s) => (
                  <SelectItem key={s.place} value={String(s.place)}>
                    {placeText(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor={`${id}-win`}>{t("assign.window")}</Label>
            <Select
              value={from}
              onValueChange={(x) => {
                setFrom(x)
                setFailed(null)
                setAgreed(false)
              }}
            >
              <SelectTrigger id={`${id}-win`} className="w-full min-w-0">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <Icon name="clock" size={18} className="text-muted-foreground" />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent>
                {(res?.data.meta.windows ?? [own]).map((w) => (
                  <SelectItem key={w} value={w}>
                    <bdi dir="ltr">{`${w}–${nextHour(w)}`}</bdi>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
      {!waiting && slot && !slot.fits && <HcNotice tone="warning">{tl(unit?.slots.some((s) => s.fits) ? "req.pickPlace" : "req.pickWindow")}</HcNotice>}
      {!waiting && slot?.fits && slot.delays_others && <HcNotice tone="warning">{tl("req.delaysOthers")}</HcNotice>}
      {moved && phase !== "error" && (
        <label htmlFor={`${id}-agreed`} className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <Checkbox id={`${id}-agreed`} checked={agreed} onCheckedChange={(x) => setAgreed(x === true)} />
          {t("assign.agreed")}
        </label>
      )}
      <Unavailable reason="thirdParty" align="start">
        <span className="flex items-start gap-2 text-sm text-foreground">
          <Checkbox checked={false} disabled aria-label={t(row.patient.guardian ? "assign.tellGuardian" : "assign.tellPatient")} className="mt-0.5" />
          <span className="flex flex-col gap-0.5">
            <span>{t(row.patient.guardian ? "assign.tellGuardian" : "assign.tellPatient")}</span>
            {row.patient.guardian && <span className="text-xs text-muted-foreground">{row.patient.guardian}</span>}
          </span>
        </span>
      </Unavailable>
      {phase === "ready" && !waiting && list.length > 0 && !unit && <p className="text-xs text-destructive">{t("assign.none", { list: list.map((u) => ltrRun(u.number)).join(", ") })}</p>}
      {taken && <HcNotice tone="warning">{taken}</HcNotice>}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}
