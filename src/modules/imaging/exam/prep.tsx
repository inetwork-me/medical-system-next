"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { burnToCd } from "@/lib/integrations/pacs"
import { Barcode } from "@/components/ds/barcode"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { IMG_NOW, RECEPTION, scannerOf, timeOf } from "../data"
import { copyToCd, isActive } from "../machine"
import { ExamStatusBadge, ImgCard, Latin, ltrRun } from "../parts"
import { imgCan } from "../roles"
import { applyStep } from "../store"
import { useImgText } from "../text"
import type { ImagingExam, ImgEvent } from "../types"
import { ExamPage, useExam } from "./frame"
import { ExamHeader } from "./header"
import { ExamSide } from "./side"

/**
 * Exam page · Prep & safety: Scans (one barcode card per exam: images, dose, status · scanner; Copy to CD through
 * the PACS adapter) and the Safety checks timeline (ordered, check-in with 2 identifiers, metal, dose, contrast and
 * kidney test, pregnancy, allergy, report). Actions: Ask to rescan · Print safety form.
 */
export function ExamPrep() {
  const t = useTranslations("imaging.prep")
  const te = useTranslations("imaging.exam")
  const { order: o, open } = useExam()
  const { b, examName, staffName } = useImgText()
  const ex = o.exams.filter(isActive)
  const checkIn = o.events.find((e) => e.kind === "checkedIn")
  const scanned = ex.some((e) => e.startedAt && e.status !== "rescan" && e.status !== "reported")

  const cd = async () => {
    const r = await burnToCd(o.id)
    applyStep(o.id, (x) => copyToCd(x, IMG_NOW, RECEPTION))
    toast.success(t("cdToast"), { description: <bdi>{t("cdToastText", { no: ltrRun(r.examId), n: r.readyInMin })}</bdi> })
  }
  const printForm = () => toast.success(t("printed"), { description: <bdi>{t("printedText", { no: ltrRun(o.id), name: b(o.patient.name) })}</bdi> })

  return (
    <ExamPage
      actions={
        <>
          {scanned && imgCan("scan") && (
            <Button data-flow="im-rescan" variant="outline" onClick={() => open("rescan")}>
              <Icon name="close-circle" size={24} />
              {te("rescan")}
            </Button>
          )}
          <Button data-flow="im-prep-print" onClick={printForm}>
            <Icon name="printer" size={24} />
            {t("print")}
          </Button>
        </>
      }
    >
      <ExamHeader order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ImgCard
            flow="im-prep-scans"
            title={t("scans")}
            text={checkIn ? <bdi>{t("scansText", { n: ex.length, time: timeOf(checkIn.at), name: checkIn.by ? staffName(checkIn.by) : "—" })}</bdi> : t("scansNotIn", { n: ex.length })}
            action={
              ex.some((e) => e.series.length) && (
                <Button data-flow="im-cd" variant="outline" size="sm" onClick={() => void cd()}>
                  <Icon name="record-circle" size={20} />
                  {t("cd")}
                </Button>
              )
            }
          >
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
              {ex.map((e) => (
                <ScanCard key={e.id} exam={e} name={examName(e)} />
              ))}
            </ul>
          </ImgCard>
          <SafetyTimeline />
        </div>
        <ExamSide order={o} />
      </div>
    </ExamPage>
  )
}

function ScanCard({ exam: e, name }: { exam: ImagingExam; name: string }) {
  const t = useTranslations("imaging.prep")
  const n = e.series.reduce((s, x) => s + x.count, 0)
  const s = scannerOf(e.scannerId)
  const where = s?.partner ? t("partner") : e.scannerId
  const parts = [e.contrast ? t("contrast") : t("plain"), n ? t("images", { n }) : null, e.doseMSv ? t("dose", { n: e.doseMSv }) : null].filter(Boolean).join(" · ")
  return (
    <li className="flex h-full flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 text-sm font-medium text-foreground">{name}</span>
        <ExamStatusBadge status={e.status} />
      </div>
      <div className="flex flex-col items-start gap-1">
        <Barcode value={e.id} height={32} label={e.id} />
        <Latin className="text-xs text-muted-foreground">{e.id}</Latin>
      </div>
      <span className="mt-auto text-xs text-muted-foreground tabular-nums">
        <bdi>
          {parts} · {ltrRun(where)}
        </bdi>
      </span>
    </li>
  )
}

const DOT: Record<string, string> = { info: "bg-info", warning: "bg-warning", destructive: "bg-destructive", done: "bg-success" }

/** Safety checks timeline: the order's events, then the standing checks (identifiers, pregnancy, contrast, allergy). */
function SafetyTimeline() {
  const t = useTranslations("imaging.prep")
  const { order: o } = useExam()
  const { b, staffName, doctorName } = useImgText()
  const ex = o.exams.filter(isActive)
  const female = o.patient.sex === "female" && o.patient.ageMonths >= 12 * 12 && o.patient.ageMonths <= 50 * 12
  const contrast = ex.some((e) => e.contrast)
  const KIND = ["ordered", "checkedIn", "metal", "dose", "started", "reported", "submitted", "critical", "signed", "sent", "rescan", "cd"] as ImgEvent["kind"][]
  const events = o.events.filter((e) => KIND.includes(e.kind)).sort((a, z) => a.at.localeCompare(z.at))
  const who = (e: ImgEvent) => (e.kind === "ordered" ? doctorName(e.by ?? "") : e.by ? staffName(e.by) : "")

  const checks: { key: string; label: string; value: string; ok: boolean }[] = [
    { key: "id", label: t("check.id"), value: o.exams.some((e) => e.checkedInAt) ? t("check.idDone") : t("check.pending"), ok: o.exams.some((e) => e.checkedInAt) },
    ...(female ? [{ key: "preg", label: t("check.pregnancy"), value: t("check.pregnancyAsked"), ok: true }] : []),
    {
      key: "contrast",
      label: t("check.contrast"),
      value: contrast ? (o.patient.kidney ? t("check.kidney", { egfr: o.patient.kidney.egfr }) : t("check.kidneyNone")) : t("check.noContrast"),
      ok: !contrast || !!o.patient.kidney,
    },
    { key: "allergy", label: t("check.allergy"), value: o.patient.allergies ? b(o.patient.allergies) : "—", ok: true },
  ]

  return (
    <ImgCard flow="im-prep-safety" title={t("safety")} text={t("safetyText")}>
      <ol className="flex flex-col">
        {events.map((e, i) => (
          <li key={`${e.kind}-${i}`} className="relative flex gap-3 pb-4 last:pb-0">
            {i < events.length - 1 && <span aria-hidden className="absolute start-[5px] top-4 bottom-0 w-px bg-border" />}
            <span aria-hidden className={cn("mt-1.5 size-[11px] shrink-0 rounded-full", DOT[e.tone ?? "done"])} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm text-foreground">
                <Latin className="me-2 text-xs text-muted-foreground">{timeOf(e.at)}</Latin>
                {t(`event.${e.kind}`)}
              </span>
              <span className="text-xs text-muted-foreground">
                <bdi>{e.note ? b(e.note) : who(e)}</bdi>
              </span>
            </div>
          </li>
        ))}
      </ol>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {checks.map((c) => (
          <div key={c.key} className="flex items-start gap-2 rounded-lg border p-3">
            <Icon name={c.ok ? "tick-circle" : "warning-2"} size={18} className={cn("mt-px shrink-0", c.ok ? "text-success" : "text-warning-soft-foreground")} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-xs text-muted-foreground">{c.label}</dt>
              <dd className="text-sm text-foreground">
                <bdi>{c.value}</bdi>
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </ImgCard>
  )
}
