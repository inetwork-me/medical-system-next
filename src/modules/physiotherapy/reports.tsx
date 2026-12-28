"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { Link } from "@/i18n/navigation"
import { saveBlob, stamp, xlsxBook } from "@/lib/export/files"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { HBars, VBars } from "@/components/reports/parts"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { DEPT_REPORT as R, PT_TODAY } from "./data"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF } from "./href"
import { PtCard, ltrRun } from "./parts"
import { ptCan } from "./roles"
import { usePtText } from "./text"
import type { MissReason } from "./types"

/** This Hijri month so far (1–9 Jumada II 1448) and the month before (Jumada I), as in the design. */
const MONTH = { from: "2026-11-11", to: PT_TODAY, prevFrom: "2026-10-12" }
export const REASON_COLOR: Record<MissReason, string> = { forgot: "bg-destructive", pain: "bg-warning", transport: "bg-warning", work: "bg-chart-1", insurance: "bg-chart-1" }
export type Tile = { label: string; value: string; line: string; tone: "success" | "warning" | "muted"; /** The line opens this page. */ href?: string }
type Row = { key: string; label: string; value: string; amount: number; color?: string }

export type ReportFigures = {
  tiles: Tile[]
  conditions: Row[]
  reasons: Row[]
  missedTotal: number
  range: string
  prev: string
  /** One bar a day, today last, with the letter of its weekday. */
  perDay: number[]
  days: string[]
  perDayText: string
  max: { perDay: number; conditions: number; reasons: number }
  /** The cards without anything to draw; they say "No sessions in this period". */
  empty?: { perDay: boolean; conditions: boolean; reasons: boolean }
}

/** The letters under the bars, Sunday first. */
export const dayLetters = (ar: boolean) => (ar ? ["ح", "ن", "ث", "ر", "خ", "ج", "س"] : ["S", "M", "T", "W", "T", "F", "S"])

function useReportText() {
  const t = useTranslations("physiotherapy.reports")
  const tm = useTranslations("physiotherapy.reports.reason")
  const { b } = usePtText()
  const dates = useDates()
  const n = (v: number) => v.toLocaleString("en-US")
  const prev = dates.month(MONTH.prevFrom)
  const range = dates.dayRange(MONTH.from, MONTH.to).replace(/\s*[–-]\s*/, "–")
  const tiles: Tile[] = [
    { label: t("kpi.sessions"), value: n(R.sessions), line: t("kpi.vs", { n: ltrRun(`+${R.vsLastPct}%`), prev }), tone: "success" },
    { label: t("kpi.attendance"), value: `${R.attendance}%`, line: t("kpi.target", { n: ltrRun(`${R.attendanceTarget}%`) }), tone: "success" },
    { label: t("kpi.signed"), value: `${R.signedSameDay}%`, line: t("kpi.target", { n: ltrRun(`${R.signedTarget}%`) }), tone: "success" },
    { label: t("kpi.missed"), value: `${R.missedPct}%`, line: t("kpi.under", { n: ltrRun(`${R.missedTarget}%`) }), tone: "muted" },
    { label: t("kpi.goals"), value: `${R.reachingGoals} / ${R.plans}`, line: t("kpi.slow", { n: R.slow }), tone: R.slow ? "warning" : "success" },
  ]
  const conditions = R.conditions.map((x) => ({ key: x.name.en, label: b(x.name), value: n(x.n), amount: x.n }))
  const reasons = (Object.entries(R.missed.reasons) as [MissReason, number][]).map(([k, v]) => ({ key: k, label: tm(k), value: n(v), amount: v, color: REASON_COLOR[k] }))
  return { t, tiles, conditions, reasons, range, prev }
}

/**
 * Physiotherapy · Reports: This month — 5 tiles (sessions done, attendance, notes signed the same day, missed sessions,
 * plans reaching their goals), Sessions per day (last 2 weeks Sun–Thu, today highlighted), Top conditions and Why
 * sessions were missed.
 */
export function PhysioReportView({ tiles, conditions, reasons, missedTotal, range, prev, perDay, days, perDayText, max, empty }: ReportFigures) {
  const t = useTranslations("physiotherapy.reports")
  const none = <EmptyState icon="activity" title={t("none")} className="py-8" />
  return (
    <div className="@container/pr flex min-w-0 flex-col gap-4 md:gap-6">
      <PtCard title={t("month")} text={<bdi>{t("monthText", { range: ltrRun(range), prev })}</bdi>}>
        <dl className="grid grid-cols-2 gap-3 @4xl/pr:grid-cols-5">
          {tiles.map((x, i) => (
            <div key={x.label} className={cn("flex flex-col gap-1 rounded-lg bg-muted p-3", i === 4 && "col-span-2 @4xl/pr:col-span-1")}>
              <dt className="text-xs text-muted-foreground">{x.label}</dt>
              <dd className="text-lg font-semibold text-foreground tabular-nums">
                <bdi>{x.value}</bdi>
              </dd>
              <dd className={cn("text-xs", x.tone === "success" ? "text-success" : x.tone === "warning" ? "text-warning-soft-foreground" : "text-muted-foreground")}>
                {x.href ? (
                  <Link href={x.href} className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    <bdi>{x.line}</bdi>
                  </Link>
                ) : (
                  <bdi>{x.line}</bdi>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </PtCard>

      <PtCard title={t("perDay")} text={perDayText}>
        {empty?.perDay ? none : <VBars values={perDay} labels={days} vmax={max.perDay} highlight={perDay.length - 1} height={170} ariaLabel={t("perDayAria")} />}
      </PtCard>

      <div className="grid grid-cols-1 items-stretch gap-4 md:gap-6 @4xl/pr:grid-cols-2">
        <PtCard title={t("top")} text={t("topText")} className="h-full">
          {empty?.conditions ? none : <HBars rows={conditions} vmax={max.conditions} />}
        </PtCard>
        <PtCard title={t("reasons")} text={t("reasonsText", { n: missedTotal })} className="h-full">
          {empty?.reasons ? none : <HBars rows={reasons} vmax={max.reasons} />}
        </PtCard>
      </div>
    </div>
  )
}

/** Physiotherapy · Reports of the sample build: the report with the sample figures of the design. Actions: Export (workbook). */
export function PhysioReports() {
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.physiotherapy")
  const { ar } = usePtText()
  const { t, tiles, conditions, reasons, range, prev } = useReportText()
  const letters = dayLetters(ar).slice(0, 5)
  const exportBook = () => {
    const file = `physiotherapy-report-${stamp()}.xlsx`
    saveBlob(
      xlsxBook(
        [
          { name: t("month"), head: ["", range], rows: tiles.map((x) => [x.label, `${x.value} · ${x.line}`.replace(/[⁦⁩]/g, "")]) },
          { name: t("perDay"), head: ["", t("perDay")], rows: R.perDay.map((v, i) => [`${i + 1}`, String(v)]) },
          { name: t("top"), head: ["", ""], rows: conditions.map((x) => [x.label, x.value]) },
          { name: t("reasons"), head: ["", ""], rows: reasons.map((x) => [x.label, x.value]) },
        ],
        { rtl: ar }
      ),
      file
    )
    toast.success(t("exported"), { description: file })
  }
  return (
    <PhysioFrame
      actions={
        ptCan("export") && (
          <Button variant="outline" onClick={exportBook}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      <PhysioReportView
        {...{ tiles, conditions, reasons, range, prev }}
        missedTotal={R.missed.total}
        perDay={R.perDay}
        days={[...letters, ...letters]}
        perDayText={t("perDayText")}
        max={{ perDay: 80, conditions: 320, reasons: 32 }}
      />
    </PhysioFrame>
  )
}
