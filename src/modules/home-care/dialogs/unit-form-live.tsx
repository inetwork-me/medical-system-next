"use client"

import * as React from "react"

import { addHomecareUnit, ApiError, changeHomecareUnit, type ApiHomecareService, type ApiHomecareUnit } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Latin, HcNotice, ltrRun } from "../parts"
import { SERVICES, useHcLive } from "../live-text"

const PLATE = /^(?=.*\p{N})[\p{L}\p{N}]+([ -][\p{L}\p{N}]+)*$/u

/** Add an ambulance, or change one (`unit`): plate, base and services on board. The server gives the number. A change can also switch it off. */
export function UnitFormLive({ unit, bases, onOpenChange, onSaved, onStale }: { unit: ApiHomecareUnit | null; bases: string[]; onOpenChange: (open: boolean) => void; onSaved: (unit: ApiHomecareUnit) => void; onStale: () => void }) {
  const { t, tl, service, refusal } = useHcLive()
  const list = React.useId()
  const [plate, setPlate] = React.useState(unit?.plate ?? "")
  const [base, setBase] = React.useState(unit?.base ?? (bases.length === 1 ? bases[0] : ""))
  const [services, setServices] = React.useState<ApiHomecareService[]>(unit?.services ?? [])
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState<"save" | "off" | null>(null)
  const [asking, setAsking] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  /** The plate the server refused: the message goes as soon as the plate changes. */
  const [taken, setTaken] = React.useState<string | null>(null)
  const p = plate.trim().replace(/\s+/g, " ")
  const plateBad = !PLATE.test(p)
  const baseBad = !base.trim()

  const save = async (off = false) => {
    setTried(true)
    setFailed(null)
    if (!off && (plateBad || baseBad)) return
    setBusy(off ? "off" : "save")
    // Switching off keeps what is saved: a half-typed plate does not go with it.
    const body = off && unit ? { plate: unit.plate, base: unit.base, services: unit.services } : { plate: p, base: base.trim(), services: SERVICES.filter((s) => services.includes(s)) }
    try {
      const { data } = unit ? await changeHomecareUnit(unit.id, { ...body, version: unit.version, ...(off ? { active: false as const } : {}) }) : await addHomecareUnit(body)
      onSaved(data)
      onOpenChange(false)
      toast.success(tl(off ? "offDone" : unit ? "changed" : "added", { unit: ltrRun(data.number) }))
    } catch (e) {
      setBusy(null)
      if (e instanceof ApiError && e.reason === "homecare_plate_taken") return setTaken(p)
      if (e instanceof ApiError && e.reason === "homecare_changed_meanwhile") onStale()
      setFailed(refusal(e) ?? tl("saveFailedText"))
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={unit ? <>{tl("change")} · <Latin>{unit.number}</Latin></> : t("ambulances.addCard")}
      icon="ambulance"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={!!busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy === "save"} disabled={!!busy}>
          {unit ? tl("save") : t("ambulances.add")}
        </Button>
      }
    >
      <Field label={tl("plate")} required error={taken !== null && taken === p ? tl("refused.plate") : tried && plateBad ? tl("plateBad") : undefined}>
        <Input value={plate} maxLength={20} onChange={(e) => setPlate(e.target.value)} dir="ltr" className="rtl:text-right" autoComplete="off" />
      </Field>
      <Field label={t("ambulances.base")} required error={tried && baseBad ? tl("baseBad") : undefined}>
        <Input value={base} maxLength={80} onChange={(e) => setBase(e.target.value)} list={list} autoComplete="off" />
      </Field>
      <datalist id={list}>
        {bases.map((b) => (
          <option key={b} value={b} />
        ))}
      </datalist>
      <div className="flex flex-col gap-1.5" role="group" aria-label={t("ambulances.services")}>
        <span className="text-xs font-medium">{t("ambulances.services")}</span>
        <div className="flex flex-wrap gap-1.5">
          {SERVICES.map((s) => {
            const on = services.includes(s)
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setServices((old) => (on ? old.filter((x) => x !== s) : [...old, s]))}
                className={cn(
                  "inline-flex h-7 items-center rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  on ? "border-primary bg-accent text-primary" : "border-border bg-card text-foreground hover:bg-muted"
                )}
              >
                {service(s)}
              </button>
            )
          })}
        </div>
      </div>
      {unit &&
        (asking ? (
          <HcNotice tone="warning" title={tl("offAsk")}>
            <span className="flex flex-col items-start gap-2">
              {tl("offText")}
              <Button variant="destructive" size="sm" onClick={() => void save(true)} loading={busy === "off"} disabled={!!busy}>
                {tl("off")}
              </Button>
            </span>
          </HcNotice>
        ) : (
          <Button variant="ghost" size="sm" className="self-start text-destructive" onClick={() => setAsking(true)} disabled={!!busy}>
            <Icon name="close" size={16} />
            {tl("off")}
          </Button>
        ))}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}
