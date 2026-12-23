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
import { DEPT_REPORT as R, PT_TODAY } from "./data"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF } from "./href"
import { PtCard, ltrRun } from "./parts"
import { ptCan } from "./roles"
import { usePtText } from "./text"
import type { MissReason } from "./types"

/** This Hijri month so far (1–9 Jumada II 1448) and the month before (Jumada I), as in the design. */
const MONTH = { from: "2026-11-11", to: PT_TODAY, prevFrom: "2026-10-12" }
const REASON_COLOR: Record<MissReason, string> = { forgot: "bg-destructive", pain: "bg-warning", transport: "bg-warning", work: "bg-chart-1", insurance: "bg-chart-1" }
type Tile = { label: string; value: string; line: string; tone: "success" | "warning" | "muted" }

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
 * sessions were missed. Sample month figures from the design. Actions: Export (workbook).
 */
export function PhysioReports() {
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.physiotherapy")
  const { ar } = usePtText()
  const { t, tiles, conditions, reasons, range, prev } = useReportText()
  const days = ar ? ["ح", "ن", "ث", "ر", "خ"] : ["S", "M", "T", "W", "T"]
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
          <Button variant="outline" onClick={exportBook} data-flow="py-rp-export">
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      <div className="@container/pr flex min-w-0 flex-col gap-4 md:gap-6">
        <PtCard flow="py-rp-month" title={t("month")} text={<bdi>{t("monthText", { range: ltrRun(range), prev })}</bdi>}>
          <dl className="grid grid-cols-2 gap-3 @4xl/pr:grid-cols-5">
            {tiles.map((x, i) => (
              <div key={x.label} className={cn("flex flex-col gap-1 rounded-lg bg-muted p-3", i === 4 && "col-span-2 @4xl/pr:col-span-1")}>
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
        </PtCard>

        <PtCard title={t("perDay")} text={t("perDayText")}>
          <VBars values={R.perDay} labels={[...days, ...days]} vmax={80} highlight={R.perDay.length - 1} height={170} ariaLabel={t("perDayAria")} />
        </PtCard>

        <div className="grid grid-cols-1 items-stretch gap-4 md:gap-6 @4xl/pr:grid-cols-2">
          <PtCard title={t("top")} text={t("topText")} className="h-full">
            <HBars rows={conditions} vmax={320} />
          </PtCard>
          <PtCard title={t("reasons")} text={t("reasonsText", { n: R.missed.total })} className="h-full">
            <HBars rows={reasons} vmax={32} />
          </PtCard>
        </div>
      </div>
    </PhysioFrame>
  )
}
