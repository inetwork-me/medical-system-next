"use client"

import * as React from "react"

import { checkHomecareUnit, type ApiHomecareItemState, type ApiHomecareService, type ApiHomecareUnit } from "@/lib/api"
import { toLatinDigits } from "@/components/ds/date-field"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { HcNotice, Latin, ltrRun } from "../parts"
import { SERVICES, useHcLive } from "../live-text"

const STATES: ApiHomecareItemState[] = ["ready", "restocked", "in_service"]
const STATE = { ready: "ready", restocked: "restocked", in_service: "inService" } as const
/** A temperature with at most one decimal, below zero allowed. */
const temp = (v: string) => toLatinDigits(v).replace("٫", ".").match(/^-?\d{0,2}(\.\d?)?/)?.[0] ?? ""
const isTemp = (v: string) => /^-?\d{1,2}(\.\d)?$/.test(v) && Number(v) >= -30 && Number(v) <= 60
const outside = (v: string) => isTemp(v) && (Number(v) < 2 || Number(v) > 8)
const text = (n: number | null | undefined) => (n == null ? "" : String(n))

/** The daily check of the running shift: oxygen level, cold box temperatures and the state of every item. It opens with the last check of the shift. */
export function CheckLive({ unit, minOxygen, canRelease, onOpenChange, onSaved }: { unit: ApiHomecareUnit; minOxygen: number; canRelease: boolean; onOpenChange: (open: boolean) => void; onSaved: (unit: ApiHomecareUnit) => void }) {
  const { t, tl, service, refusal } = useHcLive()
  const has = (s: ApiHomecareService) => unit.services.includes(s)
  const [oxygen, setOxygen] = React.useState(text(unit.check?.oxygen))
  const [lab, setLab] = React.useState(text(unit.check?.lab_temp))
  const [vaccine, setVaccine] = React.useState(text(unit.check?.vaccine_temp))
  const [items, setItems] = React.useState(unit.check?.items ?? {})
  const [release, setRelease] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const own = SERVICES.filter(has)
  const bad = {
    oxygen: has("oxygen") && (oxygen === "" || Number(oxygen) > 100),
    lab: has("lab_cold_box") && !isTemp(lab),
    vaccine: has("vaccine_cold_box") && !isTemp(vaccine),
    items: own.some((s) => !items[s]),
  }

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (Object.values(bad).some(Boolean)) return
    setBusy(true)
    try {
      const { data } = await checkHomecareUnit(unit.id, {
        ...(has("oxygen") ? { oxygen: Number(oxygen) } : {}),
        ...(has("lab_cold_box") ? { lab_temp: Number(lab) } : {}),
        ...(has("vaccine_cold_box") ? { vaccine_temp: Number(vaccine) } : {}),
        items: Object.fromEntries(own.map((s) => [s, items[s]])),
        ...(release ? { release_vaccines: true } : {}),
      })
      onSaved(data)
      onOpenChange(false)
      toast.success(tl("checkDone", { unit: ltrRun(data.number) }))
    } catch (e) {
      setBusy(false)
      setFailed(refusal(e) ?? tl("saveFailedText"))
    }
  }
  const box = (key: "lab" | "vaccine", s: ApiHomecareService, value: string, set: (v: string) => void) =>
    has(s) && (
      <Field label={`${service(s)} · °C`} required error={tried && bad[key] ? tl("tempBad") : undefined} helper={outside(value) ? t("ambulances.coldOut", { n: ltrRun(value) }) : undefined}>
        <Input value={value} onChange={(e) => set(temp(e.target.value))} inputMode="decimal" dir="ltr" className="rtl:text-right" />
      </Field>
    )

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={<>{t("ambulances.checkTitle")} · <Latin>{unit.number}</Latin></>}
      description={t("ambulances.checkFirst")}
      icon="clipboard-tick"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} loading={busy}>
          {tl("save")}
        </Button>
      }
    >
      {has("oxygen") && (
        <Field label={`${tl("oxygen")} · %`} required error={tried && bad.oxygen ? tl("oxygenBad") : undefined} helper={oxygen !== "" && Number(oxygen) < minOxygen ? t("ambulances.oxygenLow", { n: minOxygen }) : undefined}>
          <Input value={oxygen} onChange={(e) => setOxygen(toLatinDigits(e.target.value).replace(/\D/g, "").slice(0, 3))} inputMode="numeric" dir="ltr" className="rtl:text-right" />
        </Field>
      )}
      {box("lab", "lab_cold_box", lab, setLab)}
      {box("vaccine", "vaccine_cold_box", vaccine, setVaccine)}
      {unit.vaccines_aside && (
        <HcNotice tone="warning" title={tl("aside")}>
          {canRelease ? (
            <label className="flex items-center gap-2 pt-1 text-sm">
              <Checkbox checked={release} onCheckedChange={(v) => setRelease(v === true)} disabled={!isTemp(vaccine) || outside(vaccine)} />
              {tl("release")}
            </label>
          ) : (
            tl("asideText")
          )}
        </HcNotice>
      )}
      {own.length > 0 && (
        <ul className="flex flex-col gap-3">
          {own.map((s) => (
            <li key={s} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm">{service(s)}</span>
              <Segmented size="sm" value={items[s] ?? ""} onValueChange={(v) => setItems((old) => ({ ...old, [s]: v as ApiHomecareItemState }))} aria-label={service(s)} options={STATES.map((v) => ({ value: v as string, label: tl(`state.${STATE[v]}`) }))} />
            </li>
          ))}
        </ul>
      )}
      {tried && bad.items && <p className="text-xs text-destructive">{tl("refused.check")}</p>}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}
