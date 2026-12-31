"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, collectSample, type ApiWorklistOrder, type ApiWorklistTube } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { useSessionUser } from "@/components/shell/session"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import { TUBES } from "./data"
import { TubeDot } from "./parts"
import { useLabText } from "./text"
import { riyadhTime } from "./worklist-source"

/** Volume is printed for blood tubes only (the design leaves it off the urine cup and culture bottles). */
const showsMl = (t: ApiWorklistTube) => t.volume_ml && t.type !== "urine" && t.type !== "bottle"

/** 24-hour HH:MM. */
const validTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Overlay · Collect sample on the real API (Collect / Collect next / Recollect; desktop dialog 520, mobile sheet). Patient-ID check
 * with 2 identifiers, the tubes still to collect (all ticked), the collector (the signed-in user) and the time, fasting confirmed
 * (when the order asks for fasting). An unticked tube stays "to collect" (info note). Confirm needs the ID check, at least one tube
 * and a valid time; the server collects the ticked tubes and answers with the changed order. A failed save keeps the dialog open.
 * Collecting works; printing the labels waits for a printer, so the dialog and the toast say it is not connected (D49).
 */
export function CollectLive({ order, onOpenChange, onCollected }: { order: ApiWorklistOrder; onOpenChange: (open: boolean) => void; onCollected: (order: ApiWorklistOrder) => void }) {
  const t = useTranslations("labs.collect")
  const tp = useTranslations("labs.priority")
  const notConnected = useTranslations("common.availability")("thirdParty")
  const { b, ar, list } = useLabText()
  const user = useSessionUser()
  const noteId = React.useId()
  // The tubes to collect when the dialog opened (they stay listed while ticking).
  const [tubes] = React.useState(() => order.tubes)
  const [idChecked, setIdChecked] = React.useState(false)
  const [picked, setPicked] = React.useState<Set<number>>(() => new Set(order.tubes.map((x) => x.no)))
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [fasting, setFasting] = React.useState(order.fasting)
  const [saving, setSaving] = React.useState(false)
  const [timeError, setTimeError] = React.useState<"in_future" | "before_order" | null>(null)

  const left = tubes.filter((x) => !picked.has(x.no))
  const canSubmit = idChecked && picked.size > 0 && validTime(time) && !saving
  const toggle = (no: number, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s)
      if (on) n.add(no)
      else n.delete(no)
      return n
    })

  const confirm = async () => {
    if (!canSubmit) return
    setSaving(true)
    setTimeError(null)
    try {
      const res = await collectSample(order.no, { id_checked: true, tube_nos: [...picked], time, fasting_confirmed: order.fasting ? fasting : null })
      onOpenChange(false)
      onCollected(res.data)
      const remaining = res.data.tubes
      toast.success(t("toast", { n: res.collected }), {
        // The sample is saved; no label printer is connected, so nothing claims the labels came out (D49).
        description:
          res.tubes_left === 0
            ? t("live.toastAll", { note: notConnected })
            : res.tubes_left === 1
              ? t("live.toastOne", { note: notConnected, tube: b(TUBES[remaining[0]?.type ?? "gold"].the) })
              : t("live.toastMany", { note: notConnected, n: res.tubes_left }),
      })
    } catch (e) {
      setSaving(false)
      const fields = e instanceof ApiError && e.status === 422 ? e.fieldErrors : undefined
      const time0 = fields?.time?.[0]
      if (time0 === "in_future" || time0 === "before_order") {
        setTimeError(time0)
        return
      }
      if (fields?.order || fields?.tube_nos) {
        // Somebody else collected it first: the list is read again and the dialog closes.
        toast.warning(t(fields.order ? "notCollectable" : "tubeGone"))
        onOpenChange(false)
        onCollected(order)
        return
      }
      toast.error(t("failed"), { description: t("failedText"), retry: () => void confirm() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title", { name: ar ? order.patient.name_ar : order.patient.name_en })}
      description={<bdi>{t("text", { no: order.no, n: order.tests_count, priority: tp(order.priority) })}</bdi>}
      icon="drop"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void confirm()} disabled={!canSubmit} aria-describedby={noteId}>
          {t("confirm")}
        </Button>
      }
    >
      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={idChecked} onCheckedChange={(v) => setIdChecked(v === true)} />
        <span>{t("idCheck")}</span>
      </label>

      <ul aria-label={t("tubes")} className="flex flex-col overflow-hidden rounded-lg border">
        {tubes.map((x) => {
          const tests = list(x.tests.map((s) => (ar ? s.name_ar : s.name_en)))
          return (
            <li key={x.no} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-center gap-2.5 p-3 text-sm">
                <Checkbox checked={picked.has(x.no)} onCheckedChange={(v) => toggle(x.no, v === true)} />
                <TubeDot tube={x.type} size={14} />
                <span className="min-w-0 flex-1">
                  {showsMl(x) ? t("tube", { tube: b(TUBES[x.type].full), ml: x.volume_ml!, tests }) : t("tubeNoMl", { tube: b(TUBES[x.type].full), tests })}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("by")}>{(p) => <Input {...p} readOnly value={user ? b(user.name) : ""} />}</Field>
        <Field label={t("time")} error={timeError ? t(timeError === "in_future" ? "timeFuture" : "timeBefore") : undefined}>
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => {
                setTimeError(null)
                setTime(e.target.value.replace(/[^\d:]/g, ""))
              }}
              aria-invalid={!validTime(time) || timeError !== null || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="text-start tabular-nums rtl:text-right"
            />
          )}
        </Field>
      </div>

      {order.fasting && <SwitchCard label={t("fasting")} checked={fasting} onCheckedChange={setFasting} />}

      {left.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-xs font-medium text-info-soft-foreground">
          <Icon name="info-circle" size={18} className="shrink-0" />
          <span>{left.length === 1 ? capFirst(t("oneLeft", { tube: b(TUBES[left[0].type].the), plural: String(left[0].type === "bottle") })) : t("manyLeft", { n: left.length })}</span>
        </p>
      )}

      <p id={noteId} className="text-xs text-muted-foreground">
        {t("live.labels", { note: notConnected })}
      </p>
    </ResponsiveDialog>
  )
}

/** Bordered switch row: label, switch at the end (Fasting confirmed). */
function SwitchCard({ label, checked, onCheckedChange, className }: { label: React.ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void; className?: string }) {
  const id = React.useId()
  return (
    <div className={cn("flex items-center gap-3 rounded-lg border p-3", className)}>
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}
