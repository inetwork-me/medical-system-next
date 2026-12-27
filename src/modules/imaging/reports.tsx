"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { saveBlob, stamp, xlsxBook } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { HBars, VBars } from "@/components/reports/parts"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { BY_TYPE, MODALITY, MONTH, MONTH_KPIS as K, PER_DAY, REPEATS, SCANNERS, TOP_EXAMS } from "./data"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { ImgCard, ltrRun } from "./parts"
import { imgCan } from "./roles"
import { useImgText } from "./text"

export const REASON_COLOR: Record<string, string> = { moved: "bg-destructive", position: "bg-warning", prep: "bg-warning" }
/** Scanner use this month (% of opening hours busy). */
const USE: Record<string, number> = { "CT-1": 86, "CT-2": 71, "MRI-1": 92, "MRI-2": 64, "XR-1": 78, "US-1": 81, "MG-1": 38 }

export type Tile = { label: string; value: string; line: string; tone: "success" | "warning" | "muted" }
type Row = { key: string; label: string; value: string; amount: number; color?: string }

export type ReportFigures = {
  tiles: Tile[]
  top: Row[]
  reasons: Row[]
  types: Row[]
  use: Row[]
  repeatsTotal: number
  range: string
  prev: string
  /** One bar a day, today last, with the letter of its weekday. */
  perDay: number[]
  days: string[]
  max: { perDay: number; top: number; reasons: number; types: number }
  /** Shown instead of the bars of a month without scans. */
  empty?: React.ReactNode
  /** Shown instead of the scanner bars when their use cannot be measured. */
  noUse?: React.ReactNode
}

/** The letters under the bars, Sunday first. */
export const dayLetters = (ar: boolean) => (ar ? ["ح", "ن", "ث", "ر", "خ", "ج", "س"] : ["S", "M", "T", "W", "T", "F", "S"])

function useReportText() {
  const t = useTranslations("imaging.reports")
  const tr = useTranslations("imaging.reason")
  const { b, examName } = useImgText()
  const dates = useDates()
  const n = (v: number) => v.toLocaleString("en-US")
  const prev = dates.monthName(MONTH.prevFrom)
  const range = dates.dayRange(MONTH.from, MONTH.to).replace(/\s*[–-]\s*/, "–")
  const tiles: Tile[] = [
    { label: t("kpi.exams"), value: n(K.exams), line: t("kpi.examsDelta", { n: ltrRun(`+${K.examsDeltaPct}%`), prev: dates.month(MONTH.prevFrom) }), tone: "success" },
    { label: t("kpi.routine"), value: t("kpi.hours", { n: K.routineH }), line: t("kpi.target", { n: t("kpi.hours", { n: K.routineTargetH }) }), tone: "success" },
    { label: t("kpi.stat"), value: `${K.statPct}%`, line: t("kpi.target", { n: ltrRun(`${K.statTargetPct}%`) }), tone: "success" },
    { label: t("kpi.repeat"), value: `${K.repeatPct}%`, line: t("kpi.under", { n: ltrRun(`${K.repeatTargetPct}%`) }), tone: "muted" },
    { label: t("kpi.critical"), value: `${K.callsOnTime} / ${K.callsTotal}`, line: t("kpi.late", { n: K.callsTotal - K.callsOnTime, min: K.lateMin }), tone: K.callsOnTime < K.callsTotal ? "warning" : "success" },
  ]
  const top = TOP_EXAMS.map((x) => ({ key: x.code, label: examName(x.code), value: n(x.n), amount: x.n }))
  const reasons = REPEATS.map((x) => ({ key: x.reason, label: tr(x.reason), value: n(x.n), amount: x.n, color: REASON_COLOR[x.reason] }))
  const types = BY_TYPE.map((x) => ({ key: x.m, label: b(MODALITY[x.m].type), value: n(x.n), amount: x.n }))
  const use = SCANNERS.filter((s) => !s.partner).map((s) => ({ key: s.id, label: s.id, value: `${USE[s.id] ?? 0}%`, amount: USE[s.id] ?? 0, color: (USE[s.id] ?? 0) >= 90 ? "bg-warning" : undefined }))
  const repeatsTotal = REPEATS.reduce((s, x) => s + x.n, 0)
  return { t, tiles, top, reasons, types, use, repeatsTotal, range, prev }
}

/**
 * Widget / Imaging Report: This month — 5 tiles (exams, routine report time, STAT within 1 h, repeat scans, critical
 * findings called in 30 min), Exams per day (last 2 weeks, today highlighted), Top exams, Why scans were repeated,
 * Exams by type and Scanner use.
 */
export function ImagingReportView({ tiles, top, reasons, types, use, repeatsTotal, range, prev, perDay, days, max, empty, noUse }: ReportFigures) {
  const t = useTranslations("imaging.reports")
  return (
    <div className="@container/lr flex min-w-0 flex-col gap-4 md:gap-6">
      <ImgCard title={t("month")} text={<bdi>{t("monthText", { range: ltrRun(range), prev })}</bdi>}>
        <dl className="grid grid-cols-2 gap-3 @4xl/lr:grid-cols-5">
          {tiles.map((x, i) => (
            <div key={x.label} className={cn("flex flex-col gap-1 rounded-lg bg-muted p-3", i === 4 && "col-span-2 @4xl/lr:col-span-1")}>
              <dt className="text-xs text-muted-foreground">{x.label}</dt>
              <dd className="text-lg font-semibold text-foreground tabular-nums">
                <bdi>{x.value}</bdi>
              </dd>
              <dd className={cn("text-xs", x.tone === "success" ? "text-success" : x.tone === "warning" ? "text-warning-soft-foreground" : "text-muted-foreground")}>
                <bdi>{x.line}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </ImgCard>

      <ImgCard title={t("perDay")} text={t("perDayText")}>
        <VBars values={perDay} labels={days} vmax={max.perDay} highlight={perDay.length - 1} height={170} ariaLabel={t("perDayAria")} />
      </ImgCard>

      <div className="grid grid-cols-1 items-stretch gap-4 md:gap-6 @4xl/lr:grid-cols-2">
        <ImgCard title={t("top")} text={t("topText")} className="h-full">
          {empty ?? <HBars rows={top} vmax={max.top} />}
        </ImgCard>
        <ImgCard title={t("reasons")} text={t("reasonsText", { n: repeatsTotal })} className="h-full">
          {empty ?? <HBars rows={reasons} vmax={max.reasons} />}
        </ImgCard>
        <ImgCard title={t("byType")} text={t("byTypeText")} className="h-full">
          {empty ?? <HBars rows={types} vmax={max.types} />}
        </ImgCard>
        <ImgCard title={t("use")} text={t("useText")} className="h-full">
          {noUse ?? <HBars rows={use} vmax={100} />}
        </ImgCard>
      </div>
    </div>
  )
}

/** Imaging · Reports (module tab) of the sample build: Export (workbook of the month); the report with the sample figures of the design. */
export function ReportsPage() {
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.imaging")
  const { ar } = useImgText()
  const { t, tiles, top, reasons, types, use, repeatsTotal, range, prev } = useReportText()
  const letters = dayLetters(ar).slice(0, 5)
  const exportBook = () => {
    const file = `imaging-report-${stamp()}.xlsx`
    saveBlob(
      xlsxBook(
        [
          { name: t("month"), head: ["", range], rows: tiles.map((x) => [x.label, `${x.value} · ${x.line}`.replace(/[⁦⁩]/g, "")]) },
          { name: t("perDay"), head: ["", t("perDay")], rows: PER_DAY.map((d) => [d.date, String(d.n)]) },
          { name: t("top"), head: ["", ""], rows: top.map((x) => [x.label, x.value]) },
          { name: t("reasons"), head: ["", ""], rows: reasons.map((x) => [x.label, x.value]) },
          { name: t("byType"), head: ["", ""], rows: types.map((x) => [x.label, x.value]) },
        ],
        { rtl: ar }
      ),
      file
    )
    toast.success(t("exported"), { description: file })
  }
  return (
    <ImagingFrame
      actions={
        imgCan("export") && (
          <Button variant="outline" onClick={exportBook}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      <ImagingReportView
        {...{ tiles, top, reasons, types, use, repeatsTotal, range, prev }}
        perDay={PER_DAY.map((d) => d.n)}
        days={[...letters, ...letters]}
        max={{ perDay: 400, top: 1200, reasons: 40, types: 2000 }}
      />
    </ImagingFrame>
  )
}
