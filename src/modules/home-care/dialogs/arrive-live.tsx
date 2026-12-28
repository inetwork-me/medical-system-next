"use client"

import * as React from "react"

import { arriveHomecareVisit, type ApiHomecareDay, type ApiHomecareDayVisit } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { RadioGroup } from "@/components/ui/radio-group"
import { useHcLive } from "../live-text"
import { HcNotice, ltrRun } from "../parts"

const OTHER = "other"

export type StepWindow = {
  unit: string
  onOpenChange: (open: boolean) => void
  /** The new day, the visit, and what to say. */
  onSaved: (day: ApiHomecareDay, number: string, title: React.ReactNode) => void
  onStale: () => void
}

/** Arrived: the crew asks for the full name and the date of birth and ticks that they match; for a patient under 18 it notes which adult is there (D433). */
export function ArriveLive({ visit, unit, onOpenChange, onSaved, onStale }: StepWindow & { visit: ApiHomecareDayVisit }) {
  const { t, tl, d, name, refusal } = useHcLive()
  const adults = visit.identity?.adults ?? []
  const [match, setMatch] = React.useState(false)
  const [pick, setPick] = React.useState(adults.length ? "" : OTHER)
  const [adult, setAdult] = React.useState("")
  const [relation, setRelation] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)
  const known = pick !== "" && pick !== OTHER ? adults[Number(pick)] : undefined
  const who = known ? known.name : pick === OTHER ? adult.trim() : ""
  const born = visit.identity?.birth_date

  const save = async () => {
    setTried(true)
    setFailed(null)
    if (!match || (visit.patient.minor && !who)) return
    setBusy(true)
    const with_ = known ? known.relation : relation.trim()
    try {
      const day = await arriveHomecareVisit(visit.number, { confirmed: true, ...(visit.patient.minor ? { adult_name: who, ...(with_ ? { adult_relation: with_ } : {}) } : {}) })
      onSaved(day, visit.number, <bdi>{t("progress.arrived", { unit: ltrRun(unit), name: name(visit.patient) })}</bdi>)
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      const why = refusal(e)
      setFailed(why ?? t("steps.notSaved"))
      if (why) onStale()
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && onOpenChange(o)}
      icon="personalcard"
      title={t("identity.title")}
      description={t("identity.text")}
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button className="max-sm:h-11" onClick={() => void save()} loading={busy}>
          {t("progress.arrive")}
        </Button>
      }
    >
      <dl className="grid grid-cols-1 gap-3 rounded-lg bg-muted p-3 sm:grid-cols-2">
        {(
          [
            [t("identity.name"), name(visit.patient)],
            [t("identity.birth"), born ? d.short(born) : "—"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-sm font-semibold text-foreground">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1">
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox checked={match} onCheckedChange={(v) => setMatch(v === true)} aria-invalid={tried && !match ? true : undefined} />
          {t("identity.match")}
        </label>
        {tried && !match && <p className="text-xs text-destructive">{t("identity.matchBad")}</p>}
      </div>
      {visit.patient.minor && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-medium">{t("identity.adult")}</legend>
          {adults.length > 0 && (
            <RadioGroup value={pick} onValueChange={setPick} aria-label={t("identity.adult")}>
              {adults.map((a, i) => (
                <RadioOption key={i} value={String(i)} title={a.name} />
              ))}
              <RadioOption value={OTHER} title={t("identity.other")} />
            </RadioGroup>
          )}
          {pick === OTHER && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t("identity.adultName")} required>
                <Input value={adult} maxLength={150} onChange={(e) => setAdult(e.target.value)} className="max-sm:h-11" />
              </Field>
              <Field label={t("identity.relation")}>
                <Input value={relation} maxLength={60} onChange={(e) => setRelation(e.target.value)} className="max-sm:h-11" />
              </Field>
            </div>
          )}
          {tried && !who && <p className="text-xs text-destructive">{t("identity.adultBad")}</p>}
        </fieldset>
      )}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}
