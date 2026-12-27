"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import {
  ApiError,
  checkInImagingPatient,
  findImagingCheckIn,
  holdImagingExam,
  orderImagingKidneyTest,
  overrideImagingSafety,
  type ApiImagingCheckIn,
  type ApiImagingName,
} from "@/lib/api"
import { ButtonGroup } from "@/components/ds/button-group"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { riyadhTime, useHolds } from "@/modules/labs/worklist-source"
import { KvRow, Latin, PriorityChip, ltrRun } from "./parts"
import { useImgText } from "./text"

type Seen = { data: ApiImagingCheckIn; state: "in" | "already" | "held"; at: string; waitsTest: boolean }

/** The shortest reason the server keeps. */
const MIN_REASON = 3

/**
 * Overlay · Check in patients on the real API: the MRN is read (scanner or typed) and every open exam of the patient is checked in at once,
 * so closing the dialog loses nothing. A contrast exam without a good kidney test stops first: order a quick test in Lab, hold it for
 * today, or (a radiologist) go on with a reason.
 */
export function CheckInLive({ initialMrn, onOpenChange, onChanged }: { initialMrn?: string; onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  const t = useTranslations("imaging.checkIn")
  const ts = useTranslations("imaging.start")
  const tw = useTranslations("imaging.worklist")
  const { ar, age } = useImgText()
  const mayOverride = useHolds("imaging.safety.override")
  const [mrn, setMrn] = React.useState(initialMrn ?? "")
  const [error, setError] = React.useState<string | null>(null)
  const [held, setHeld] = React.useState<ApiImagingCheckIn | null>(null)
  const [reason, setReason] = React.useState("")
  const [list, setList] = React.useState<Seen[]>([])
  const [busy, setBusy] = React.useState(false)
  const name = (n: ApiImagingName) => (ar ? n.name_ar : n.name_en)

  const put = (row: Seen) => setList((l) => [row, ...l.filter((x) => x.data.patient.mrn !== row.data.patient.mrn)])

  /** The answer of a check-in goes on the list; one that is still stopped shows its warning. */
  const landed = (data: ApiImagingCheckIn, checkedIn: number, waitsTest = false) => {
    onChanged()
    setHeld(null)
    setReason("")
    setMrn("")
    put({ data, waitsTest, state: checkedIn > 0 ? "in" : data.state === "held" ? "held" : "already", at: checkedIn > 0 || !data.at ? new Date().toISOString() : data.at })
  }

  /** Runs one step; a stop for the kidney test reads the patient again, any other failure keeps everything typed. */
  const run = async (step: () => Promise<void>, who: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await step()
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setError(t("notFound", { mrn: ltrRun(who) }))
      else if (e instanceof ApiError && (e.status === 409 || e.reason === "kidney_needed" || e.reason === "lab_off" || e.reason === "not_needed")) {
        toast.warning(t("changed"))
        onChanged()
        await findImagingCheckIn(who).then(
          (res) => setHeld(res.data.kidney ? res.data : null),
          () => setHeld(null)
        )
      } else if (e instanceof ApiError && e.reason === "no_doctor") toast.warning(t("noDoctor"))
      else toast.error(t("failed"), { description: t("failedText"), retry: () => void run(step, who) })
    } finally {
      setBusy(false)
    }
  }

  const add = () => {
    const who = mrn.trim()
    if (!who) return
    void run(async () => {
      const { data } = await findImagingCheckIn(who)
      if (data.kidney) {
        setHeld(data)
        setReason("")
        return
      }
      if (data.state === "already") {
        setMrn("")
        put({ data, state: "already", at: data.at ?? new Date().toISOString(), waitsTest: false })
        return
      }
      const res = await checkInImagingPatient(data.patient.mrn)
      landed(res.data, res.checked_in)
    }, who)
  }

  const warn = held?.kidney ?? null

  const quickTest = () => {
    if (!held || !warn) return
    void run(async () => {
      const res = await orderImagingKidneyTest(warn.exam_nos[0])
      landed(res.data, res.checked_in, true)
      toast.success(t("labToast"), { description: <bdi>{t("labToastText", { no: ltrRun(res.lab_order_no), name: name(res.data.patient) })}</bdi> })
    }, held.patient.mrn)
  }

  const notToday = () => {
    if (!held || !warn) return
    void run(async () => {
      let told = false
      let data = held
      for (const no of warn.exam_nos) {
        const res = await holdImagingExam(no)
        data = res.data
        told = told || res.doctor_told
      }
      // The exams without contrast can still be done today.
      const others = data.exams.some((e) => e.status === "ordered" && !warn.exam_nos.includes(e.exam_no))
      const done = others ? await checkInImagingPatient(data.patient.mrn) : { data, checked_in: 0 }
      landed(done.data, done.checked_in)
      toast.message(t("heldToast", { name: name(data.patient) }), told && warn.doctor ? { description: t("heldToastText", { doctor: name(warn.doctor) }) } : undefined)
    }, held.patient.mrn)
  }

  const goOn = () => {
    if (!held || !warn || reason.trim().length < MIN_REASON) return
    void run(async () => {
      for (const no of warn.exam_nos) await overrideImagingSafety(no, { kinds: ["kidney"], reason: reason.trim() })
      const res = await checkInImagingPatient(held.patient.mrn)
      landed(res.data, res.checked_in)
    }, held.patient.mrn)
  }

  const done = list.filter((x) => x.state === "in").length
  const finish = () => {
    onOpenChange(false)
    if (done) toast.success(t("toast", { n: done }), { description: t("toastText") })
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="scan-barcode"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("close")}
        </Button>
      }
      primary={
        <Button data-flow="im-ci-done" onClick={finish} disabled={!done || busy}>
          {t("done", { n: done })}
        </Button>
      }
    >
      <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-primary/50 bg-accent/40 p-4 text-center">
        <Icon name="scan-barcode" size={28} className="text-primary" />
        <span className="text-sm font-medium text-foreground">{t("ready")}</span>
        <span className="text-xs text-muted-foreground">{t("readyText")}</span>
      </div>

      <Field label={t("mrn")} error={error ?? undefined}>
        {(p) => (
          <div className="flex gap-2">
            <Input
              {...p}
              data-flow="im-ci-mrn"
              value={mrn}
              maxLength={40}
              onChange={(e) => setMrn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return
                e.preventDefault()
                add()
              }}
              placeholder="MRN-15530"
              dir="ltr"
              className="flex-1 tabular-nums rtl:text-right"
            />
            <Button data-flow="im-ci-add" variant="outline" onClick={add} disabled={busy || !mrn.trim()}>
              {t("add")}
            </Button>
          </div>
        )}
      </Field>

      {held && warn && (
        <section data-flow="im-ci-warn" className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-warning-soft-foreground" aria-live="polite">
          <div className="flex items-start gap-2.5">
            <Icon name="warning-2" size={20} className="mt-px shrink-0" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("warnTitle")}</span>
              <span className="text-xs">
                <bdi>
                  {name(held.patient)} · {warn.exams.map(name).join(" · ")} · <Latin>{warn.order_no}</Latin>
                </bdi>
              </span>
            </div>
          </div>
          <dl className="flex flex-col rounded-md bg-card p-3 text-foreground">
            {warn.scanner && (
              <KvRow label={t("room")}>
                <bdi>{warn.scanner.is_partner ? t("partner") : [warn.scanner.code, warn.scanner.model].filter(Boolean).join(" · ")}</bdi>
              </KvRow>
            )}
            <KvRow label={t("lastKidney")} tone="text-destructive">
              {warn.egfr === null || warn.months === null ? (
                t("noKidney")
              ) : (
                <>
                  <bdi>{t("kidneyAgo", { n: warn.months, egfr: ltrRun(warn.egfr) })}</bdi>
                  {warn.state === "low" && warn.limit !== null && <span className="block text-xs">{t("lowKidney", { egfr: ltrRun(warn.egfr), n: warn.limit })}</span>}
                  {warn.state === "no_limit" && <span className="block text-xs">{ts("needRadiologist")}</span>}
                </>
              )}
            </KvRow>
            <KvRow label={t("why")}>{t("whyText")}</KvRow>
          </dl>
          {mayOverride && (
            <Field label={ts("overrideReason")}>
              <Input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="bg-card text-foreground" />
            </Field>
          )}
          <ButtonGroup stack="sm">
            <Button variant="destructive" onClick={notToday} disabled={busy}>
              {t("notToday")}
            </Button>
            {mayOverride && (
              <Button variant="outline" onClick={goOn} disabled={busy || reason.trim().length < MIN_REASON}>
                {tw("checkIn")}
              </Button>
            )}
            {warn.can_order_test ? (
              <Button data-flow="im-ci-quick" onClick={quickTest} disabled={busy}>
                {t("quickTest")}
              </Button>
            ) : (
              <UnavailableTip>
                <Button disabled>{t("quickTest")}</Button>
              </UnavailableTip>
            )}
          </ButtonGroup>
        </section>
      )}

      {list.length > 0 && (
        <section data-flow="im-ci-list" className="flex flex-col gap-2">
          <h3 className="text-xs font-medium text-foreground">{t("scannedNow", { n: list.length })}</h3>
          <ul className="flex flex-col overflow-hidden rounded-lg border">
            {list.map((x) => (
              <li key={x.data.patient.mrn} className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0">
                <Avatar size="sm">
                  <AvatarFallback>{x.data.patient.initials}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">{name(x.data.patient)}</span>
                    <PriorityChip priority={x.data.priority} statOnly />
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    <bdi>
                      {x.data.exams.slice(0, 2).map(name).join(" · ")}
                      {x.data.patient.age_months !== null && ` · ${age({ ageMonths: x.data.patient.age_months })}`} · <Latin>{x.data.orders.join(", ")}</Latin>
                    </bdi>
                  </span>
                  {x.waitsTest && <span className="text-xs text-warning-soft-foreground">{t("waitKidney")}</span>}
                  {x.data.exams.some((e) => e.needs_approval) && <span className="text-xs text-warning-soft-foreground">{t("needsApproval")}</span>}
                </div>
                <span className={x.state === "in" ? "text-xs font-medium text-success" : x.state === "held" ? "text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
                  <bdi>{t(`state.${x.state}`, { time: ltrRun(riyadhTime(x.at)) })}</bdi>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </ResponsiveDialog>
  )
}
