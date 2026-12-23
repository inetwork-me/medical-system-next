"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { scannerOf, timeOf } from "../data"
import { canStart, canWrite, isActive, uncalledCriticals } from "../machine"
import { ExamStatusBadge, FLAG_TEXT, FlagChip, ImgCard, ImgChip, Latin, Notice, ScanImage, ltrRun } from "../parts"
import { examHref } from "../href"
import { imgCan } from "../roles"
import { useImgText } from "../text"
import type { ImagingExam, ImagingOrder, ReportSection } from "../types"
import { ExamPage, useExam } from "./frame"
import { ExamHeader } from "./header"
import { ExamSide } from "./side"

/** Exam page actions on Images & findings: Ask to rescan · Sign & send (or Write report while nothing waits to sign, or Start scan while nothing is scanned yet). */
function useImageActions() {
  const t = useTranslations("imaging.exam")
  const { order: o, open } = useExam()
  const toSign = o.exams.some((e) => e.status === "to_sign")
  const toWrite = o.exams.find((e) => canWrite(e))
  const toStart = o.exams.some((e) => isActive(e) && canStart(e))
  const scanned = o.exams.some((e) => e.startedAt && e.status !== "rescan" && e.status !== "reported" && isActive(e))
  return (
    <>
      {scanned && imgCan("scan") && (
        <Button data-flow="im-rescan" variant="outline" onClick={() => open("rescan")}>
          <Icon name="close-circle" size={24} />
          {t("rescan")}
        </Button>
      )}
      {toSign && imgCan("sign") ? (
        <Button data-flow="im-sign" onClick={() => open("sign")}>
          <Icon name="tick-circle" size={24} />
          {t("signSend")}
        </Button>
      ) : toWrite && imgCan("write") ? (
        <Button asChild>
          <Link href={examHref(o.id, "write", { exam: toWrite.id })}>
            <Icon name="edit-2" size={24} />
            {t("write")}
          </Link>
        </Button>
      ) : toStart && imgCan("scan") ? (
        <Button data-flow="im-start-scan" onClick={() => open("start")}>
          <Icon name="scan" size={24} />
          {t("startScan")}
        </Button>
      ) : null}
    </>
  )
}

/** Critical banner: "Critical: 12 mm bleed on CT brain · Call Dr. … by 11:22 and log the read-back." + Log critical call. */
export function CriticalBanner({ order: o }: { order: ImagingOrder }) {
  const t = useTranslations("imaging.exam.critical")
  const { b, doctorName } = useImgText()
  const { open } = useExam()
  const list = uncalledCriticals(o)
  if (!list.length) return null
  const c = list[0]
  return (
    <Notice
      tone="destructive"
      title={<bdi>{t("title", { text: b(c.finding.text) })}</bdi>}
      action={
        imgCan("logCall") && (
          <Button data-flow="im-exam-call" variant="destructive" onClick={() => open("call")} className="shrink-0">
            <Icon name="call-calling" size={20} />
            {t("log")}
          </Button>
        )
      }
    >
      <bdi>{t("text", { doctor: doctorName(o.orderedBy), time: timeOf(c.deadline) })}</bdi>
    </Notice>
  )
}

/** Exam page · Images & findings: header, critical banner, images card, a findings table per reported exam, then the rest. */
export function ExamImages() {
  const { order: o } = useExam()
  const actions = useImageActions()
  const reported = o.exams.filter((e) => isActive(e) && (e.status === "to_sign" || e.status === "reported") && e.report)
  const rest = o.exams.filter((e) => isActive(e) && !reported.includes(e))
  return (
    <ExamPage actions={actions}>
      <ExamHeader order={o} />
      <CriticalBanner order={o} />
      <div className="grid grid-cols-1 items-start gap-4 md:gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4 md:gap-6">
          <ImagesCard order={o} />
          {reported.map((e) => (
            <FindingsCard key={e.id} exam={e} />
          ))}
          {rest.length > 0 && <OtherExams order={o} exams={rest} all={reported.length === 0} />}
        </div>
        <ExamSide order={o} />
      </div>
    </ExamPage>
  )
}

/** Images: "From PACS", "4 series · 584 images · DICOM", the series tiles and Open viewer. */
function ImagesCard({ order: o }: { order: ImagingOrder }) {
  const t = useTranslations("imaging.exam.images")
  const { b, examName } = useImgText()
  const { open } = useExam()
  const withImages = o.exams.filter((e) => isActive(e) && e.series.length)
  // The first scanned exam's series on the tiles (the viewer lists every exam).
  const first = withImages[0]
  const series = first?.series ?? []
  const total = series.reduce((s, x) => s + x.count, 0)
  return (
    <ImgCard
      title={t("title")}
      text={first ? <bdi>{t("text", { exam: examName(first), n: series.length, m: total })}</bdi> : t("none")}
      action={
        <div className="flex items-center gap-2">
          <ImgChip tone="info">{t("pacs")}</ImgChip>
        </div>
      }
    >
      {series.length > 0 ? (
        <>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {series.map((s, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => open("viewer", first.id)}
                  className="group flex w-full flex-col overflow-hidden rounded-lg bg-[#0b0d10] text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <ScanImage kind={s.thumb} className="aspect-[4/3] w-full transition-opacity group-hover:opacity-85" />
                  <span className="flex items-center gap-1 px-2.5 py-2 text-xs text-white/90">
                    <span className="min-w-0 flex-1 truncate">{b(s.label)}</span>
                    <Latin className="text-white/70">{s.count}</Latin>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Button data-flow="im-open-viewer" variant="outline" className="self-start" onClick={() => open("viewer")}>
            <Icon name="maximize-4" size={20} />
            {t("open")}
          </Button>
        </>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{t("noneText")}</p>
      )}
    </ImgCard>
  )
}

/** Groups a report's rows by sub-heading (one card per group, as the design splits CT brain in two). */
function groupsOf(e: ImagingExam, b: (v: { en: string; ar: string }) => string, name: string) {
  const out: { title: string; rows: ReportSection[] }[] = []
  for (const r of e.report?.sections ?? []) {
    const title = r.group ? b(r.group) : name
    const g = out.find((x) => x.title === title)
    if (g) g.rows.push(r)
    else out.push({ title, rows: [r] })
  }
  return out
}

/** "Scanned 10:31 · CT-1 SOMATOM · 214 images". */
export function useScanLine() {
  const t = useTranslations("imaging.exam")
  return (e: ImagingExam) => {
    const s = scannerOf(e.scannerId)
    const where = s?.partner ? t("partner") : `${e.scannerId} ${s?.model ?? ""}`.trim()
    const n = e.series.reduce((x, y) => x + y.count, 0)
    return e.scannedAt ? t("scanLine", { time: timeOf(e.scannedAt), where: ltrRun(where), n }) : t("scanLineNo", { where: ltrRun(where) })
  }
}

/** Findings per exam (a card per group): Finding · Result · Flag · Unit · Normal · Previous. Wide: table; compact: rows. */
function FindingsCard({ exam: e }: { exam: ImagingExam }) {
  const t = useTranslations("imaging.exam.findings")
  const { b, examName } = useImgText()
  const line = useScanLine()
  const groups = groupsOf(e, b, examName(e))
  return (
    <>
      {groups.map((g) => (
        <section key={g.title} className="@container/fd flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
          <header className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="text-lg font-semibold text-foreground">{g.title}</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                <bdi>{line(e)}</bdi>
              </p>
            </div>
            <ExamStatusBadge status={e.status} />
          </header>
          <div className="hidden overflow-hidden rounded-lg border @2xl/fd:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[18%]" />
                <col className="w-[13%]" />
                <col className="w-[9%]" />
                <col className="w-[13%]" />
                <col className="w-[15%]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["finding", "result", "flag", "unit", "normal", "previous"] as const).map((k) => (
                    <th key={k} className="h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4">
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.key} className={cn("border-t", r.flag === "critical" && "bg-destructive-soft")}>
                    <td className="px-2 py-2.5 ps-4 text-foreground">
                      {b(r.name)}
                      {r.where && <span className="block text-xs text-muted-foreground">{b(r.where)}</span>}
                    </td>
                    <td className={cn("px-2 py-2.5 font-medium", r.flag && r.flag !== "normal" ? FLAG_TEXT[r.flag] : "text-foreground")}>{b(r.text) || "—"}</td>
                    <td className="px-2 py-2.5">{r.flag && <FlagChip flag={r.flag} />}</td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground">{r.unit ? <Latin>{r.unit}</Latin> : "—"}</td>
                    <td className="px-2 py-2.5 text-xs text-muted-foreground">{r.normal ? b(r.normal) : "—"}</td>
                    <td className="px-2 py-2.5 pe-4 text-xs text-muted-foreground">{r.previous ? b(r.previous) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @2xl/fd:hidden">
            {g.rows.map((r) => (
              <li key={r.key} className={cn("flex items-start gap-3 border-b py-2.5 last:border-b-0", r.flag === "critical" && "-mx-2 rounded-md bg-destructive-soft px-2")}>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{b(r.name)}</span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>{[r.where ? b(r.where) : null, r.normal ? t("normalIs", { v: b(r.normal) }) : null].filter(Boolean).join(" · ")}</bdi>
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={cn("text-sm font-medium", r.flag && r.flag !== "normal" ? FLAG_TEXT[r.flag] : "text-foreground")}>
                    <bdi>{r.unit ? ltrRun(`${b(r.text) || "—"} ${r.unit}`) : b(r.text) || "—"}</bdi>
                  </span>
                  {r.flag && r.flag !== "normal" && <FlagChip flag={r.flag} />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

/** Exams not reported yet: "CT chest · Scanning now · report due 12:30 · Write report", "X-ray left wrist · To scan · due 11:40". */
function OtherExams({ order: o, exams, all }: { order: ImagingOrder; exams: ImagingExam[]; all?: boolean }) {
  const t = useTranslations("imaging.exam.other")
  const { examName } = useImgText()
  const { open } = useExam()
  const lineOf = (e: ImagingExam) => {
    if (e.status === "scanning") return t("scanning", { time: e.dueAt ? timeOf(e.dueAt) : "—" })
    if (e.status === "to_report") return e.dueAt ? t("toReport", { time: timeOf(e.dueAt) }) : t("toReportNoDue")
    if (e.status === "rescan") return t("rescan")
    if (e.status === "ordered") return t("ordered")
    return e.dueAt ? t("toScan", { time: timeOf(e.dueAt) }) : t("toScanNoDue")
  }
  return (
    <ImgCard title={t(all ? "titleAll" : "title")} text={t(all ? "textAll" : "text", { n: exams.length })}>
      <ul className="flex flex-col">
        {exams.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">
                <bdi>
                  {examName(e)} · <Latin>{e.id}</Latin>
                </bdi>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{lineOf(e)}</span>
            </div>
            <ExamStatusBadge status={e.status} />
            {canWrite(e) && imgCan("write") ? (
              <Button data-flow="im-write" size="sm" variant="outline" asChild>
                <Link href={examHref(o.id, "write", { exam: e.id })}>{t("write")}</Link>
              </Button>
            ) : canStart(e) && e.status !== "ordered" && imgCan("scan") ? (
              <Button size="sm" variant="outline" onClick={() => open("start")}>
                {t("start")}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </ImgCard>
  )
}
