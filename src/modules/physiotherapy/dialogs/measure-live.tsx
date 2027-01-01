"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  addPhysioMeasure,
  getPhysioMeasureTypes,
  voidPhysioMeasure,
  type ApiPhysioMeasureRow,
  type ApiPhysioMeasureSide,
  type ApiPhysioMeasures,
  type ApiPhysioMeasureType,
  type ApiPhysioPlanArea,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { signed, textOrNull } from "../digits"
import { useApiName } from "../plan/frame-live"
import { usePtText } from "../text"
import { WhenFields, nowHere, pastMoment } from "../when-fields"
import { useStepError } from "./step-error"

/** The client's list of measures. The page keeps it (`cache`), so a second window reads nothing. */
export type MeasureTypes = { current: ApiPhysioMeasureType[] | null }

const numberOf = (v: string) => (/\d/.test(v) ? Number(v) : null)

/**
 * While a closing list fades out, the rest of the dialog takes no click and the focus then goes back to the select, so the
 * first click on the next box was lost. Without the fade the list is gone at once.
 */
const SHUT = "data-[state=closed]:animate-none!"

type AddProps = {
  no: string
  area: ApiPhysioPlanArea
  startsOn: string
  createdOn: string
  /** The rows on the page: a measure that has a goal keeps it. */
  rows: ApiPhysioMeasureRow[]
  cache: MeasureTypes
  onOpenChange: (open: boolean) => void
  onDone: (data: ApiPhysioMeasures) => void
  onChanged: () => void
}

/** Overlay · Add measure: one result of a measure of the plan's area, with its goal, the time and the tool. */
export function AddMeasureLive({ no, area, startsOn, createdOn, rows, cache, onOpenChange, onDone, onChanged }: AddProps) {
  const t = useTranslations("physiotherapy.measure")
  const tm = useTranslations("physiotherapy.plan.measures")
  const tr = useTranslations("physiotherapy.planSteps.refused")
  const tcm = useTranslations("common")
  const name = useApiName()
  const { ar } = usePtText()
  const failed = useStepError()
  // A baseline may be taken before the first session, from the day the plan was created (D565).
  const earliest = createdOn < startsOn ? createdOn : startsOn
  const [types, setTypes] = React.useState<ApiPhysioMeasureType[] | "failed" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  const [typeId, setTypeId] = React.useState("")
  const [side, setSide] = React.useState<ApiPhysioMeasureSide | "">("")
  const [value, setValue] = React.useState("")
  const [goal, setGoal] = React.useState("")
  const [tool, setTool] = React.useState("")
  const [at, setAt] = React.useState(nowHere)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    let live = true
    const show = (all: ApiPhysioMeasureType[]) => live && setTypes(all.filter((x) => x.areas.includes(area)))
    if (cache.current) {
      show(cache.current)
      return
    }
    getPhysioMeasureTypes().then(
      ({ data }) => {
        cache.current = data
        show(data)
      },
      () => live && setTypes("failed")
    )
    return () => {
      live = false
    }
  }, [area, attempt, cache])

  const list = types && types !== "failed" ? types : []
  const type = list.find((x) => String(x.id) === typeId)
  const kept = type && rows.find((r) => r.type_id === type.id && r.side === (type.has_side ? side || null : null))?.goal
  const inRange = (v: number | null) => v !== null && !!type && v >= type.min && v <= type.max
  const range = type && t("range", { min: type.min, max: type.max })
  const result = numberOf(value)
  const goalNo = numberOf(goal)
  const goalOk = kept != null || goalNo === null || inRange(goalNo)
  const timeOk = pastMoment(at.date, at.time) && at.date >= earliest
  const ok = !!type && (!type.has_side || !!side) && inRange(result) && goalOk && timeOk && !saving

  const toolOf = (x: ApiPhysioMeasureType | undefined) => (x && (ar ? x.tool_ar : x.tool_en)) ?? ""
  // The measure fills in its usual tool, but never over a tool the user typed.
  const pick = (id: string) => {
    const next = list.find((x) => String(x.id) === id)
    setTypeId(id)
    setSide("")
    if (!tool.trim() || tool === toolOf(type)) setTool(toolOf(next))
  }

  const save = async () => {
    if (!ok || !type || result === null) return
    setSaving(true)
    try {
      const { data } = await addPhysioMeasure(no, { type_id: type.id, side: type.has_side && side ? side : null, value: result, goal: kept != null ? null : goalNo, date: at.date, time: at.time, tool: textOrNull(tool) })
      onOpenChange(false)
      onDone(data)
      toast.success(tm("added"), { description: tm("addedText") })
    } catch (e) {
      setSaving(false)
      failed(e, {
        again: () => void save(),
        changed: () => {
          onOpenChange(false)
          onChanged()
        },
      })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      icon="chart-2"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!ok}>
          {tm("add")}
        </Button>
      }
    >
      {types === null && (
        <div className="flex flex-col gap-3" role="status" aria-label={t("loading")}>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {types === "failed" && (
        <EmptyState
          icon="danger"
          title={t("loadFailed")}
          className="py-8"
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setTypes(null)
                setAttempt((n) => n + 1)
              }}
            >
              {tcm("actions.tryAgain")}
            </Button>
          }
        />
      )}
      {types !== null && types !== "failed" && list.length === 0 && <EmptyState icon="chart-2" title={t("none")} description={t("noneText")} className="py-8" />}
      {list.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("which")} required className={type?.has_side ? undefined : "sm:col-span-2"}>
              {(f) => (
                <Select value={typeId} onValueChange={pick}>
                  <SelectTrigger {...f} className="w-full">
                    <SelectValue placeholder={t("choose")} />
                  </SelectTrigger>
                  <SelectContent className={SHUT}>
                    {list.map((x) => (
                      <SelectItem key={x.id} value={String(x.id)}>
                        {name(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            {type?.has_side && (
              <Field label={t("side")} required>
                {(f) => (
                  <Select value={side} onValueChange={(v) => setSide(v as ApiPhysioMeasureSide)}>
                    <SelectTrigger {...f} className="w-full">
                      <SelectValue placeholder={t("choose")} />
                    </SelectTrigger>
                    <SelectContent className={SHUT}>
                      <SelectItem value="left">{t("sides.left")}</SelectItem>
                      <SelectItem value="right">{t("sides.right")}</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </Field>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={type?.unit ? `${t("result")} (${type.unit})` : t("result")} required helper={range} error={value !== "" && type && !inRange(result) ? range : undefined}>
              {(f) => <Input {...f} inputMode="decimal" dir="ltr" value={value} onChange={(e) => setValue(signed(e.target.value))} className="tabular-nums rtl:text-right" />}
            </Field>
            <Field label={t("goal")} helper={kept != null ? t("goalKept") : undefined} error={!goalOk ? range : undefined}>
              {(f) => <Input {...f} inputMode="decimal" dir="ltr" value={kept != null ? String(kept) : goal} disabled={kept != null} onChange={(e) => setGoal(signed(e.target.value))} className="tabular-nums rtl:text-right" />}
            </Field>
          </div>
          <WhenFields
            date={at.date}
            time={at.time}
            min={earliest}
            dateLabel={t("date")}
            timeLabel={t("time")}
            error={at.date && at.time.length === 5 && !timeOk ? tr(at.date < earliest ? "before_plan" : "time_in_future") : undefined}
            onDate={(date) => setAt((a) => ({ ...a, date }))}
            onTime={(time) => setAt((a) => ({ ...a, time }))}
          />
          <Field label={t("tool")}>{(f) => <Input {...f} value={tool} maxLength={80} onChange={(e) => setTool(e.target.value)} />}</Field>
        </>
      )}
    </ResponsiveDialog>
  )
}

/** Overlay · Entered by mistake: the latest result of a measure leaves the table and the progress, with a reason. */
export function VoidMeasureLive({ row, onOpenChange, onDone, onChanged }: { row: ApiPhysioMeasureRow; onOpenChange: (open: boolean) => void; onDone: (data: ApiPhysioMeasures) => void; onChanged: () => void }) {
  const t = useTranslations("physiotherapy.measure")
  const tcm = useTranslations("common")
  const name = useApiName()
  const failed = useStepError()
  const [reason, setReason] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const ok = !!reason.trim() && !saving
  const what = [name(row), row.side && t(`sides.${row.side}`), `\u2066${row.result.value}\u2069${row.unit ? ` ${row.unit}` : ""}`].filter(Boolean).join(" · ")

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data } = await voidPhysioMeasure(row.result.id, reason.trim())
      onOpenChange(false)
      onDone(data)
      toast.success(t("voided"), { description: <bdi>{what}</bdi> })
    } catch (e) {
      setSaving(false)
      failed(e, {
        again: () => void save(),
        changed: () => {
          onOpenChange(false)
          onChanged()
        },
      })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("mistake")}
      description={<bdi>{what}</bdi>}
      icon="danger"
      width="sm:max-w-120"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {tcm("actions.cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} disabled={!ok}>
          {t("mistake")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t("mistakeText")}</p>
      <Field label={t("mistakeReason")} required>
        {(f) => <Input {...f} value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />}
      </Field>
    </ResponsiveDialog>
  )
}
