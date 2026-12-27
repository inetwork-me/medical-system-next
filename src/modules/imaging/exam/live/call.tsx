"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { ApiError, getImagingOrderPage, logImagingCriticalCall, type ApiImagingCallHow, type ApiImagingOrderPage } from "@/lib/api"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useNow } from "@/modules/labs/order/use-live"
import { riyadhTime } from "@/modules/labs/worklist-source"
import { validTime } from "../../dialogs/start-scan"
import { KvRow, Latin } from "../../parts"
import { useApiName } from "../header-live"

const HOW = { phone: "phone", in_person: "inPerson", secure_message: "secureMessage" } as const satisfies Record<ApiImagingCallHow, string>
const HOWS = Object.keys(HOW) as ApiImagingCallHow[]
const TEXT_MAX = 1000

type Finding = NonNullable<NonNullable<ApiImagingOrderPage["critical"]>["next"]>
type Props = { order: ApiImagingOrderPage; onClose: () => void; onSaved: () => void }

/**
 * Overlay · Log critical finding call on the real API: the earliest finding nobody called in (D186). The server keeps the date of the call (D274).
 * A failed save keeps the dialog open with everything typed.
 */
export function CallLive({ order: page, onClose, onSaved }: Props) {
  const [found] = React.useState(() => page.critical?.next ?? null)
  return found ? <CallForm page={page} found={found} onClose={onClose} onSaved={onSaved} /> : null
}

function CallForm({ page, found, onClose, onSaved }: { page: ApiImagingOrderPage; found: Finding; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("imaging.call")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const name = useApiName()
  const now = useNow()
  const { order: o } = page
  const [doctors] = React.useState(() => page.doctors ?? [])
  const [spokeTo, setSpokeTo] = React.useState(() => String(doctors[0]?.id ?? ""))
  const [how, setHow] = React.useState<ApiImagingCallHow>("phone")
  const [time, setTime] = React.useState(() => riyadhTime(Date.now()))
  const [timeError, setTimeError] = React.useState<"future" | "beforeFound" | null>(null)
  const [readBack, setReadBack] = React.useState(false)
  const [instruction, setInstruction] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  const left = Math.floor((new Date(found.call_by).getTime() - now) / 60_000)
  const doctor = doctors.find((d) => String(d.id) === spokeTo)
  const ok = readBack && !!doctor && validTime(time) && !saving

  const save = async () => {
    if (!ok) return
    setSaving(true)
    setTimeError(null)
    try {
      const { data } = await logImagingCriticalCall(o.no, { finding_id: found.id, spoke_to: doctor.id, how, time, read_back: true, instruction: instruction.trim() || null })
      toast.success(t("toast"), { description: <bdi>{t("toastText", { doctor: name(doctor), time, n: data.minutes })}</bdi> })
      onSaved()
    } catch (e) {
      setSaving(false)
      const code = e instanceof ApiError ? e.refused?.code : undefined
      if (code === "future") return setTimeError("future")
      if (code === "before_found") return setTimeError("beforeFound")
      if (code || (e instanceof ApiError && e.status === 404)) {
        toast.warning(ts("changed"))
        return onSaved()
      }
      toast.error(tw("failed"), { description: tw("failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && !saving && onClose()}
      title={t("title")}
      description={<bdi>{found.text}</bdi>}
      icon="call-calling"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose} disabled={saving}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button data-flow="im-cc-save" variant="destructive" onClick={() => void save()} disabled={!ok}>
          {t("confirm")}
        </Button>
      }
    >
      <dl data-flow="im-cc-details" className="flex flex-col">
        <KvRow label={t("patient")}>
          {name(o.patient)} · <Latin>{o.patient.mrn}</Latin>
        </KvRow>
        <KvRow label={t("doctor")}>{o.doctor ? (o.doctor.ext ? t("doctorExt", { doctor: name(o.doctor), ext: o.doctor.ext }) : name(o.doctor)) : "—"}</KvRow>
        <KvRow label={t("reported")}>
          <Latin>{riyadhTime(found.found_at)}</Latin>
        </KvRow>
        <KvRow label={t("callBy")} tone="text-destructive">
          <bdi>{t(left < 0 ? "overdue" : "left", { time: riyadhTime(found.call_by), n: Math.abs(left) })}</bdi>
        </KvRow>
      </dl>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t("spokeTo")} required>
          {(p) => (
            <Select value={spokeTo} onValueChange={setSpokeTo}>
              <SelectTrigger {...p} data-flow="im-cc-spoke" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((d) => (
                  <SelectItem key={d.id} value={String(d.id)}>
                    {name(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("how")}>
          {(p) => (
            <Select
              value={how}
              onValueChange={(v) => {
                const next = HOWS.find((h) => h === v)
                if (next) setHow(next)
              }}
            >
              <SelectTrigger {...p} data-flow="im-cc-how" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOWS.map((h) => (
                  <SelectItem key={h} value={h}>
                    {t(`howOpt.${HOW[h]}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("time")} required className="sm:col-span-2" error={timeError ? t(timeError) : undefined}>
          {(p) => (
            <Input
              {...p}
              data-flow="im-cc-time"
              inputMode="numeric"
              maxLength={5}
              placeholder="HH:MM"
              value={time}
              onChange={(e) => {
                setTime(e.target.value.replace(/[^\d:]/g, ""))
                setTimeError(null)
              }}
              aria-invalid={!validTime(time) || !!timeError || undefined}
              dir="ltr"
              startIcon={<Icon name="clock" size={20} />}
              className="tabular-nums rtl:text-right"
            />
          )}
        </Field>
      </div>

      <label data-flow="im-cc-readback" className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={readBack} onCheckedChange={(v) => setReadBack(v === true)} />
        {t("readBack")}
      </label>

      <Field label={t("instruction")}>
        {(p) => <Textarea {...p} dir="auto" data-flow="im-cc-instruction" rows={3} maxLength={TEXT_MAX} value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={t("instructionHint")} />}
      </Field>
    </ResponsiveDialog>
  )
}

/** The same dialog from Write report, which does not hold the finding and the doctors: it reads the order first. `onSaved` gets the findings that are left. */
export function CallFromReport({ no, onClose, onSaved }: { no: string; onClose: () => void; onSaved: (critical: ApiImagingOrderPage["critical"]) => void }) {
  const t = useTranslations("imaging.call")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.write")
  const tc = useTranslations("common.actions")
  const [page, setPage] = React.useState<ApiImagingOrderPage | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    const ctl = new AbortController()
    getImagingOrderPage(no, ctl.signal).then(
      (res) => setPage(res.data),
      () => !ctl.signal.aborted && setFailed(true)
    )
    return () => ctl.abort()
  }, [no, attempt])

  if (page?.critical?.next && page.can.log_call) {
    const after = () =>
      getImagingOrderPage(no).then(
        (res) => onSaved(res.data.critical),
        () => onClose()
      )
    return <CallLive order={page} onClose={onClose} onSaved={() => void after()} />
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("title")}
      description={failed ? ts("loadFailed") : page ? ts("changed") : ts("loading")}
      icon="call-calling"
      tone="destructive"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={onClose}>
          {t("cancel")}
        </Button>
      }
      primary={
        failed && (
          <Button
            variant="outline"
            onClick={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          >
            {tc("tryAgain")}
          </Button>
        )
      }
    >
      {failed ? <p className="text-sm text-muted-foreground">{tw("loadFailedText")}</p> : !page && <Skeleton className="h-40 w-full rounded-lg" />}
    </ResponsiveDialog>
  )
}
