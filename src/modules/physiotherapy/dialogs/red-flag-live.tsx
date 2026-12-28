"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  closePhysioRedFlag,
  getPhysioFlagOptions,
  logPhysioFlagCall,
  reportPhysioRedFlag,
  type ApiPhysioCallHow,
  type ApiPhysioFlagCall,
  type ApiPhysioFlagOptions,
  type ApiPhysioMeasureSide,
  type ApiPhysioPlanFlag,
  type ApiPhysioPlanFrame,
} from "@/lib/api"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { validTime } from "@/modules/imaging/dialogs/start-scan"
import { KvRow, Latin, ltrRun } from "../parts"
import { useApiName } from "../plan/frame-live"
import { TimeInput, nowHere } from "../when-fields"
import { useStepError } from "./step-error"

type Props = {
  plan: ApiPhysioPlanFrame
  onOpenChange: (open: boolean) => void
  /** The frame after the step. */
  onDone: (plan: ApiPhysioPlanFrame) => void
  onChanged: () => void
}

const HOW: { value: ApiPhysioCallHow; key: "phone" | "inPerson" | "secureMessage" }[] = [
  { value: "phone", key: "phone" },
  { value: "in_person", key: "inPerson" },
  { value: "secure_message", key: "secureMessage" },
]
const EMERGENCY = "emergency"
const SIDES: ApiPhysioMeasureSide[] = ["left", "right"]
const minuteOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))

/** The findings and the doctors to call, read when the window opens. */
function useOptions(no: string) {
  const [got, setGot] = React.useState<ApiPhysioFlagOptions | "failed" | null>(null)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    const ctl = new AbortController()
    getPhysioFlagOptions(no, ctl.signal).then(
      ({ data }) => setGot(data),
      () => {
        if (!ctl.signal.aborted) setGot("failed")
      }
    )
    return () => ctl.abort()
  }, [no, attempt])
  return {
    options: got === "failed" ? null : got,
    failed: got === "failed",
    again: () => {
      setGot(null)
      setAttempt((n) => n + 1)
    },
  }
}

function Loading({ failed, again }: { failed: boolean; again: () => void }) {
  const t = useTranslations("physiotherapy.redFlag")
  const tcm = useTranslations("common")
  if (failed)
    return (
      <EmptyState
        icon="danger"
        title={t("loadFailed")}
        className="py-6"
        actions={
          <Button variant="outline" size="sm" onClick={again}>
            {tcm("actions.tryAgain")}
          </Button>
        }
      />
    )
  return (
    <div role="status" aria-label={t("loading")} className="flex flex-col gap-4">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}

/** The call as typed. `who` is empty until the list is read: then the referring doctor, who comes first. */
function useCall(options: ApiPhysioFlagOptions | null) {
  const [who, setWho] = React.useState("")
  const [how, setHow] = React.useState<ApiPhysioCallHow>("phone")
  const [time, setTime] = React.useState(() => nowHere().time)
  const [readBack, setReadBack] = React.useState(false)
  const [instruction, setInstruction] = React.useState("")
  const chosen = who || (options?.doctors[0] ? String(options.doctors[0].id) : options ? EMERGENCY : "")
  const call: ApiPhysioFlagCall | null =
    chosen && validTime(time) && readBack && instruction.trim() ? { doctor_id: chosen === EMERGENCY ? null : Number(chosen), how, time, read_back: true, instruction: instruction.trim() } : null
  return { chosen, setWho, how, setHow, time, setTime, readBack, setReadBack, instruction, setInstruction, call }
}

/** Time of call, Spoke to and How, in the drawn grid; `before` is the first field of it. */
function CallGrid({ c, options, before }: { c: ReturnType<typeof useCall>; options: ApiPhysioFlagOptions; before?: React.ReactNode }) {
  const t = useTranslations("physiotherapy.redFlag")
  const tc = useTranslations("physiotherapy.clear")
  const th = useTranslations("imaging.call.howOpt")
  const name = useApiName()
  const ext = options.doctors.find((d) => String(d.id) === c.chosen)?.ext
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {before}
      <Field label={t("time")} required>
        {(f) => <TimeInput {...f} data-flow="pt-rf-time" value={c.time} onChange={c.setTime} />}
      </Field>
      <Field label={t("spokeTo")} required helper={ext ? <bdi>{t("ext", { ext: ltrRun(ext) })}</bdi> : undefined}>
        {(f) => (
          <Select value={c.chosen} onValueChange={c.setWho}>
            <SelectTrigger {...f} data-flow="pt-rf-spoke" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.doctors.map((d) => (
                <SelectItem key={d.id} value={String(d.id)}>
                  {name(d)}
                </SelectItem>
              ))}
              <SelectItem value={EMERGENCY}>{tc("emergency")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("how")}>
        {(f) => (
          <Select value={c.how} onValueChange={(v) => c.setHow(v as ApiPhysioCallHow)}>
            <SelectTrigger {...f} data-flow="pt-rf-how" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HOW.map((h) => (
                <SelectItem key={h.value} value={h.value}>
                  {th(h.key)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
    </div>
  )
}

function CallText({ c }: { c: ReturnType<typeof useCall> }) {
  const t = useTranslations("physiotherapy.redFlag")
  return (
    <>
      <label data-flow="pt-rf-readback" className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={c.readBack} onCheckedChange={(v) => c.setReadBack(v === true)} />
        {t("readBack")}
      </label>
      <Field label={t("instruction")} required error={c.readBack && !c.instruction.trim() ? t("needInstruction") : undefined}>
        {(f) => <Textarea {...f} data-flow="pt-rf-instruction" rows={3} maxLength={1000} value={c.instruction} onChange={(e) => c.setInstruction(e.target.value)} placeholder={t("instructionHint")} />}
      </Field>
    </>
  )
}

/**
 * Overlay · Report a red flag: the drawn window with the findings of the clinic's list, their side and Other. Saving stops the session and pauses the
 * plan; "Doctor not called yet" saves it before a doctor is reached, and the call is logged from the red bar.
 */
export function RedFlagLive({ session, ...props }: Props & { session: string }) {
  const { plan: p, onOpenChange, onDone, onChanged } = props
  const t = useTranslations("physiotherapy.redFlag")
  const tm = useTranslations("physiotherapy.measure")
  const tc = useTranslations("physiotherapy.clear")
  const name = useApiName()
  const failedStep = useStepError()
  const { options, failed, again } = useOptions(p.no)
  const c = useCall(options)
  const [pick, setPick] = React.useState("")
  const [side, setSide] = React.useState<ApiPhysioMeasureSide | "">("")
  const [other, setOther] = React.useState("")
  const [found, setFound] = React.useState(() => nowHere().time)
  const [later, setLater] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const finding = options?.findings.find((f) => String(f.id) === pick) ?? null
  const doctor = p.doctor ? name(p.doctor) : "—"
  // The referring doctor is the first of the list when there is one who can be called.
  const ext = p.doctor && options?.doctors[0]?.name_en === p.doctor.name_en ? options.doctors[0].ext : null
  const ok = !!finding && (!finding.has_side || !!side) && (!finding.other || !!other.trim()) && validTime(found) && (later || !!c.call) && !saving

  const save = async () => {
    if (!ok || !finding) return
    const call = later ? null : c.call
    setSaving(true)
    try {
      const { data } = await reportPhysioRedFlag(session, { finding_id: finding.id, side: finding.has_side && side ? side : null, other_text: finding.other ? other.trim() : null, found, ...(call ? { call } : {}) })
      onOpenChange(false)
      onDone(data)
      if (!call) {
        toast.success(t("toast"), { description: t("toastNoCall") })
        return
      }
      const to = options?.doctors.find((d) => d.id === call.doctor_id)
      // Around midnight the call is on the next day.
      const n = (minuteOf(call.time) - minuteOf(found) + 1440) % 1440
      toast.success(t("toast"), { description: <bdi>{t("toastText", { doctor: to ? name(to) : tc("emergency"), time: ltrRun(call.time), n })}</bdi> })
    } catch (e) {
      setSaving(false)
      failedStep(e, {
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
      description={finding ? <bdi>{finding.other ? other || name(finding) : name(finding)}</bdi> : undefined}
      icon="danger"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} disabled={!ok} data-flow="pt-rf-confirm">
          {t("confirm")}
        </Button>
      }
    >
      {!options ? (
        <Loading failed={failed} again={again} />
      ) : (
        <>
          <Field label={t("finding")} required>
            {(f) => (
              <Select
                value={pick}
                onValueChange={(v) => {
                  setPick(v)
                  setSide("")
                }}
              >
                <SelectTrigger {...f} data-flow="pt-rf-finding" className="w-full">
                  <SelectValue placeholder={tm("choose")} />
                </SelectTrigger>
                <SelectContent>
                  {options.findings.map((x) => (
                    <SelectItem key={x.id} value={String(x.id)}>
                      {name(x)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          {finding?.has_side && (
            <Field label={t("side")} required>
              {(f) => (
                <Select value={side} onValueChange={(v) => setSide(v as ApiPhysioMeasureSide)}>
                  <SelectTrigger {...f} className="w-full">
                    <SelectValue placeholder={tm("choose")} />
                  </SelectTrigger>
                  <SelectContent>
                    {SIDES.map((x) => (
                      <SelectItem key={x} value={x}>
                        {tm(`sides.${x}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          )}
          {finding?.other && (
            <Field label={t("other")} required>
              {(f) => <Input {...f} maxLength={200} value={other} onChange={(e) => setOther(e.target.value)} placeholder={t("otherText")} />}
            </Field>
          )}
          <dl className="flex flex-col">
            <KvRow label={t("patient")}>
              <bdi>{name(p.patient)}</bdi> · <Latin>{p.patient.mrn}</Latin>
            </KvRow>
            <KvRow label={t("referredBy")}>{ext ? <bdi>{t("doctorExt", { doctor, ext: ltrRun(ext) })}</bdi> : doctor}</KvRow>
            <KvRow label={t("callWithin")} tone="text-destructive">
              {t("now")}
            </KvRow>
          </dl>
          <label className="flex cursor-pointer items-center gap-2.5 text-sm">
            <Checkbox checked={later} onCheckedChange={(v) => setLater(v === true)} />
            {t("notCalled")}
          </label>
          {later ? (
            <Field label={t("found")} required>
              {(f) => <TimeInput {...f} data-flow="pt-rf-found" value={found} onChange={setFound} />}
            </Field>
          ) : (
            <>
              <CallGrid
                c={c}
                options={options}
                before={
                  <Field label={t("found")} required>
                    {(f) => <TimeInput {...f} data-flow="pt-rf-found" value={found} onChange={setFound} />}
                  </Field>
                }
              />
              <CallText c={c} />
            </>
          )}
        </>
      )}
    </ResponsiveDialog>
  )
}

/** Overlay · Log the call: a call for a red flag that is open. A second call adds to the first; both stay. */
export function FlagCallLive({ plan: p, flag, text, onOpenChange, onDone, onChanged }: Props & { flag: ApiPhysioPlanFlag; text: string }) {
  const t = useTranslations("physiotherapy.redFlag")
  const tc = useTranslations("physiotherapy.clear")
  const name = useApiName()
  const failedStep = useStepError()
  const { options, failed, again } = useOptions(p.no)
  const c = useCall(options)
  const [saving, setSaving] = React.useState(false)

  const save = async () => {
    if (!c.call || saving) return
    const call = c.call
    setSaving(true)
    try {
      const { data } = await logPhysioFlagCall(flag.id, call)
      onOpenChange(false)
      onDone(data)
      const to = options?.doctors.find((d) => d.id === call.doctor_id)
      toast.success(t("callToast"), { description: <bdi>{t("callToastText", { doctor: to ? name(to) : tc("emergency"), time: ltrRun(call.time) })}</bdi> })
    } catch (e) {
      setSaving(false)
      failedStep(e, {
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
      title={t("logCall")}
      description={<bdi>{text}</bdi>}
      icon="danger"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={!c.call || saving}>
          {t("logCall")}
        </Button>
      }
    >
      {!options ? (
        <Loading failed={failed} again={again} />
      ) : (
        <>
          <CallGrid c={c} options={options} />
          <CallText c={c} />
        </>
      )}
    </ResponsiveDialog>
  )
}

/** Overlay · Logged by mistake: a senior therapist closes the red flag with one line why. It is never deleted. */
export function CloseFlagLive({ flag, text, onOpenChange, onDone, onChanged }: Omit<Props, "plan"> & { flag: ApiPhysioPlanFlag; text: string }) {
  const t = useTranslations("physiotherapy.redFlag")
  const failedStep = useStepError()
  const [why, setWhy] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const ok = !!why.trim() && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    try {
      const { data } = await closePhysioRedFlag(flag.id, why.trim())
      onOpenChange(false)
      onDone(data)
      toast.success(t("mistakeToast"))
    } catch (e) {
      setSaving(false)
      failedStep(e, {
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
      description={<bdi>{text}</bdi>}
      icon="danger"
      tone="destructive"
      width="sm:max-w-110"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button variant="destructive" onClick={() => void save()} disabled={!ok}>
          {t("mistake")}
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{t("mistakeText")}</p>
      <Field label={t("mistakeWhy")} required>
        {(f) => <Input {...f} maxLength={255} value={why} onChange={(e) => setWhy(e.target.value)} />}
      </Field>
    </ResponsiveDialog>
  )
}
