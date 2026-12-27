"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, finishHomeVisit, getHomeVisitForm, type ApiHomeFinishInput, type ApiHomeVisitDetail, type ApiHomeVisitForm } from "@/lib/api"
import { bi } from "@/lib/mock/bi"
import { useDates } from "@/i18n/dates"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AllergyNote, PainFields, PayFields, SignFields, VaccineFields, type Pay, type Vaccine } from "@/modules/home-care/dialogs/finish-parts"
import { fieldDay, hhmm as clockOf, isoDay, useHcLive } from "@/modules/home-care/live-text"
import { HcNotice, ltrRun } from "@/modules/home-care/parts"
import { useHomeRefusal } from "../home-text"
import { addDays } from "../data"
import { useCalendarContext } from "./data"
import type { Shared } from "./overlays"

type Props = { s: Shared; visit: ApiHomeVisitDetail }

/** Complete the home visit (HOM-06): the form of the visit, then its fields. The parts are the ones of the visit by ambulance (D434). */
export function CompleteHome({ s, visit }: Props) {
  const t = useTranslations("appointments.home.complete")
  const tc = useTranslations("common.actions")
  const { tl } = useHcLive()
  const { id } = s.a
  const [form, setForm] = React.useState<ApiHomeVisitForm | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getHomeVisitForm(id, c.signal).then(
      (res) => {
        if (!c.signal.aborted) setForm(res.data)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [id, tick])
  if (form) return <VisitForm s={s} visit={visit} f={form} />
  return (
    <ResponsiveDialog open onOpenChange={() => s.go("details")} icon="house" title={t("title")} width="sm:max-w-130">
      {failed ? (
        <EmptyState
          icon="danger"
          title={tl("loadFailed")}
          description={tl("loadFailedText")}
          actions={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFailed(false)
                setTick((n) => n + 1)
              }}
            >
              {tc("tryAgain")}
            </Button>
          }
        />
      ) : (
        <div role="status" aria-label={tl("loading")}>
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      )}
    </ResponsiveDialog>
  )
}

function VisitForm({ s, visit, f }: Props & { f: ApiHomeVisitForm }) {
  const t = useTranslations("appointments.home.complete")
  const th = useTranslations("appointments.home")
  const to = useTranslations("appointments.ov")
  const na = useTranslations("common.availability")("notAvailable")
  const { t: hc, tl, name } = useHcLive()
  const refusal = useHomeRefusal()
  const locale = useLocale()
  const dates = useDates()
  const { clock } = useCalendarContext()
  const legend = React.useId()
  const therapist = visit.role === "therapist"
  // A session of a plan of care keeps its note in Physiotherapy; the first assessment writes it here.
  const session = f.session_id !== null
  const assessment = therapist && !session
  const vaccine = f.vaccines !== null
  const staff = (s.d.doctor ? bi({ en: s.d.doctor.name_en, ar: s.d.doctor.name_ar }, locale) : s.doctorName) || "—"

  const [shot, setShot] = React.useState<Vaccine>({ batch: "", site: "", watched: false })
  const [notes, setNotes] = React.useState("")
  const [exercises, setExercises] = React.useState<number[]>([])
  const [pain, setPain] = React.useState({ painBefore: "", painAfter: "" })
  const [nextOn, setNextOn] = React.useState(false)
  const [nextDate, setNextDate] = React.useState<string | undefined>(undefined)
  const [nextTaken, setNextTaken] = React.useState(false)
  const [pay, setPay] = React.useState<Pay>("later")
  const [receipt, setReceipt] = React.useState("")
  const [note, setNote] = React.useState("")
  const [reviewed, setReviewed] = React.useState(false)
  const [pin, setPin] = React.useState("")
  const [pinWrong, setPinWrong] = React.useState(false)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<string | null>(null)

  const asksPay = f.payment !== null && !f.payment.paid
  const amount = f.payment?.amount ?? 0
  const time = ltrRun(s.time)
  const bad = {
    batch: vaccine && shot.batch === "",
    site: vaccine && shot.site === "",
    watched: vaccine && !shot.watched,
    session: assessment && notes.trim() === "",
    exercises: !!f.exercises?.length && exercises.length === 0,
    pain: therapist && (pain.painBefore === "" || pain.painAfter === ""),
    next: nextOn && !nextDate,
    receipt: asksPay && pay === "mada" && receipt.length !== 6,
    reviewed: !reviewed,
    pin: f.pin_required && pin.length !== 4,
  }
  const blocked = Object.values(bad).some(Boolean)

  const confirm = async () => {
    setTried(true)
    setFailed(null)
    setPinWrong(false)
    if (blocked) return
    setBusy(true)
    const written = [assessment ? notes.trim() : "", note.trim()].filter(Boolean).join("\n\n")
    const body: ApiHomeFinishInput = {
      note: written || null,
      ...(vaccine ? { vaccine: { batch_id: Number(shot.batch), site: shot.site || null, watched: shot.watched } } : {}),
      ...(pain.painBefore !== "" ? { pain_before: Number(pain.painBefore) } : {}),
      ...(pain.painAfter !== "" ? { pain_after: Number(pain.painAfter) } : {}),
      ...(session ? { exercises } : {}),
      reviewed,
      ...(f.pin_required ? { pin } : {}),
      ...(session && nextOn && nextDate ? { next_date: nextDate } : {}),
      ...(asksPay && pay !== "later" ? { payment: { method: pay, ...(pay === "mada" ? { receipt } : {}) } } : {}),
    }
    try {
      const { data, meta } = await finishHomeVisit(s.a.id, body)
      s.after(data)
      const parts = [
        vaccine ? th("toast.vaccineAdded", { name: s.first }) : session ? th("toast.sessionAdded", { name: s.first }) : th("toast.visitSaved"),
        meta.paid !== null ? th("toast.collected", { n: meta.paid }) : asksPay && amount > 0 ? th("toast.billLater", { n: amount }) : "",
        meta.next ? th("toast.nextBooked", { date: `${dates.weekdayShort(meta.next.date)} ${dates.dayMonth(meta.next.date)}`, time }) : "",
      ].filter(Boolean)
      toast.success(th("toast.done"), { description: parts.join(" · ") })
      s.close()
    } catch (e) {
      setBusy(false)
      // Nothing is saved when the time of the next session is not free: the visit stays open.
      if (body.next_date && e instanceof ApiError && (e.code === "slot_taken" || e.reason === "home_travel" || ["start", "date", "next_date"].some((k) => e.fieldErrors?.[k]))) {
        setNextTaken(true)
        return
      }
      if (e instanceof ApiError && e.fieldErrors?.pin) setPinWrong(true)
      setFailed(refusal(e) ?? hc("steps.notSaved"))
      if (e instanceof ApiError && (e.reason === "homecare_not_at_patient" || e.reason === "homecare_step_changed")) s.reread()
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(o) => !busy && !o && s.go("details")}
      icon="house"
      title={t("title")}
      description={<bdi>{hc("finish.arrivedAt", { name: s.name, service: name({ name_en: f.service_en, name_ar: f.service_ar }), time: f.arrived_at ? ltrRun(clockOf(f.arrived_at)) : "—" })}</bdi>}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" className="max-sm:h-11" onClick={() => s.go("details")} disabled={busy}>
          {to("cancel")}
        </Button>
      }
      primary={
        <Button className="max-sm:h-11" onClick={() => void confirm()} loading={busy}>
          <Icon name="tick-circle" size={24} />
          {t("confirm")}
        </Button>
      }
    >
      <AllergyNote patient={f.patient} />
      {f.vaccines !== null && (
        <VaccineFields
          batches={f.vaccines}
          watchMinutes={f.watch_minutes}
          required
          value={shot}
          onChange={(v) => setShot((old) => ({ ...old, ...v }))}
          bad={{ batch: tried && bad.batch, site: tried && bad.site, watched: tried && bad.watched }}
          none={t("noVaccine")}
          watched={t("observed")}
        />
      )}
      {therapist && (
        <Field label={t("sessionNotes")} required={assessment} helper={session ? na : undefined} error={tried && bad.session ? t("sessionRequired") : undefined}>
          <Textarea value={notes} maxLength={4000} disabled={session} onChange={(e) => setNotes(e.target.value)} placeholder={t("sessionPlaceholder")} className="min-h-16" />
        </Field>
      )}
      {!!f.exercises?.length && (
        <fieldset className="flex flex-col gap-1.5" aria-labelledby={legend} aria-invalid={(tried && bad.exercises) || undefined}>
          <legend id={legend} className="mb-1.5 text-xs font-medium">
            {t("exercises")}
            <span aria-hidden className="text-destructive">
              *
            </span>
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {f.exercises.map((x) => (
              <label key={x.id} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2.5 text-sm has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent max-sm:min-h-11">
                <Checkbox checked={exercises.includes(x.id)} onCheckedChange={(v) => setExercises((xs) => (v === true ? [...xs, x.id] : xs.filter((i) => i !== x.id)))} />
                {name(x)}
              </label>
            ))}
          </div>
          {tried && bad.exercises && <p className="text-xs text-destructive">{t("exercisesRequired")}</p>}
        </fieldset>
      )}
      {(therapist || f.wound) && <PainFields before={pain.painBefore} after={pain.painAfter} onChange={(v) => setPain((old) => ({ ...old, ...v }))} required={therapist} bad={tried && bad.pain} />}
      {session && (
        <>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox
              checked={nextOn}
              onCheckedChange={(v) => {
                setNextOn(v === true)
                setNextTaken(false)
              }}
              className="mt-0.5"
            />
            <span className="flex flex-col gap-0.5">
              {t("next")}
              <span className="text-xs text-muted-foreground">{t("nextText", { time, staff })}</span>
            </span>
          </label>
          {nextOn && (
            <Field label={t("nextDate")} required error={nextTaken ? t("nextTaken", { staff, time }) : tried && bad.next ? t("nextRequired") : undefined}>
              {(p) => (
                <DatePicker
                  {...p}
                  value={nextDate ? fieldDay(nextDate) : undefined}
                  min={fieldDay(addDays(clock.today, 1))}
                  onChange={(d) => {
                    setNextDate(d ? isoDay(d) : undefined)
                    setNextTaken(false)
                  }}
                  placeholder={t("nextDatePlaceholder")}
                />
              )}
            </Field>
          )}
        </>
      )}
      {asksPay && (
        <PayFields title={t("fee", { n: amount })} mada={t("pay.mada", { name: staff })} cash={t("pay.cash", { name: staff })} pay={pay} onPay={setPay} receipt={receipt} onReceipt={setReceipt} bad={tried && bad.receipt} />
      )}
      <Field label={t("note")} helper={session ? na : undefined}>
        <Input value={note} maxLength={900} disabled={session} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} />
      </Field>
      <SignFields reviewed={reviewed} onReviewed={setReviewed} reviewedBad={tried && bad.reviewed} pinRequired={f.pin_required} pin={pin} onPin={setPin} pinBad={tried && bad.pin} pinWrong={pinWrong} />
      {tried && blocked && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-xs text-destructive-soft-foreground">
          <Icon name="danger" size={18} className="shrink-0" />
          {t("errors")}
        </p>
      )}
      {failed && (
        <HcNotice tone="destructive" title={tl("saveFailed")}>
          {failed}
        </HcNotice>
      )}
    </ResponsiveDialog>
  )
}
