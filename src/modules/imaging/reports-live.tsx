"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { exportImagingMonthReport, getImagingMonthReport, type ApiImagingMonthReport } from "@/lib/api"
import { TAB_PERMISSIONS } from "@/config/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { MODALITY } from "./data"
import { ImagingFrame } from "./frame"
import { IMAGING_HREF } from "./href"
import { ImgCard, ltrRun } from "./parts"
import { ImagingReportView, REASON_COLOR, dayLetters, type ReportFigures, type Tile } from "./reports"
import { useImgText } from "./text"

const count = (v: number) => v.toLocaleString("en-US")
const percent = (v: number | null) => (v === null ? "—" : `${v}%`)

/** The end of the bars' scale: the first round number that is above the tallest bar and gives four even steps. */
function scaleEnd(max: number) {
  let unit = 1
  for (;;) {
    for (const step of [1, 2, 5]) if (step * unit * 4 >= max) return step * unit * 4
    unit *= 10
  }
}

const longest = (rows: { amount: number }[]) => Math.max(...rows.map((x) => x.amount), 1) * 1.07

/** The texts, tones and scales of the API's figures. */
function useFigures(): (r: ApiImagingMonthReport) => ReportFigures {
  const t = useTranslations("imaging.reports")
  const tr = useTranslations("imaging.reason")
  const tc = useTranslations("common")
  const { b, ar } = useImgText()
  const dates = useDates()
  return (r) => {
    const { exams, routine, stat, repeat, critical } = r
    const change = exams.change_pct === null ? "—" : `${exams.change_pct > 0 ? "+" : ""}${exams.change_pct}%`
    const meets = (ok: boolean | null, good: Tile["tone"] = "success"): Tile["tone"] => (ok === null ? "muted" : ok ? good : "warning")
    const tiles: Tile[] = [
      { label: t("kpi.exams"), value: exams.done === 0 ? "—" : count(exams.done), line: t("kpi.examsDelta", { n: ltrRun(change), prev: dates.month(r.compared_from) }), tone: (exams.change_pct ?? 0) > 0 ? "success" : "muted" },
      {
        label: t("kpi.routine"),
        value: routine.hours === null ? "—" : t("kpi.hours", { n: routine.hours }),
        line: t("kpi.target", { n: t("kpi.hours", { n: routine.target_hours }) }),
        tone: meets(routine.hours === null ? null : routine.hours <= routine.target_hours),
      },
      { label: t("kpi.stat"), value: percent(stat.pct), line: t("kpi.target", { n: ltrRun(`${stat.target_pct}%`) }), tone: meets(stat.pct === null ? null : stat.pct >= stat.target_pct) },
      { label: t("kpi.repeat"), value: percent(repeat.pct), line: t("kpi.under", { n: ltrRun(`${repeat.target_pct}%`) }), tone: meets(repeat.pct === null ? null : repeat.pct < repeat.target_pct, "muted") },
      {
        label: t("kpi.critical"),
        value: critical.total === 0 ? "—" : `${count(critical.on_time)} / ${count(critical.total)}`,
        line: critical.longest_minutes === null ? t("kpi.lateOnly", { n: critical.late }) : t("kpi.late", { n: critical.late, min: critical.longest_minutes }),
        tone: meets(critical.total === 0 ? null : critical.late === 0),
      },
    ]
    const letters = dayLetters(ar)
    const top = r.top_exams.map((x) => ({ key: x.code, label: ar ? x.name_ar : x.name_en, value: count(x.exams), amount: x.exams }))
    const reasons = r.reasons.map((x) => ({ key: x.reason, label: tr(x.reason), value: count(x.rescans), amount: x.rescans, color: REASON_COLOR[x.reason] }))
    const types = r.by_type.map((x) => ({ key: x.modality, label: b(MODALITY[x.modality].type), value: count(x.exams), amount: x.exams }))
    const use = (r.scanners ?? []).map((x) => ({ key: x.code, label: x.code, value: percent(x.pct), amount: x.pct ?? 0, color: (x.pct ?? 0) >= 90 ? "bg-warning" : undefined }))
    const perDay = r.per_day.map((x) => x.exams)
    return {
      tiles,
      top,
      reasons,
      types,
      use,
      repeatsTotal: repeat.rescans,
      // The month is the one of the main calendar, like the figures of the API.
      range: dates.dayRange(r.from, r.to).replace(/\s*[–-]\s*/, "–"),
      prev: dates.monthName(r.compared_from),
      perDay,
      days: r.per_day.map((x) => letters[new Date(`${x.day}T00:00:00Z`).getUTCDay()] ?? ""),
      max: { perDay: scaleEnd(Math.max(...perDay, 1)), top: longest(top), reasons: longest(reasons), types: longest(types) },
      empty: exams.done === 0 ? <EmptyState icon="scan" title={t("empty")} className="py-8" /> : undefined,
      noUse: r.scanners === null ? <EmptyState icon="scan" title={tc("availability.notAvailable")} description={t("noHours")} className="py-8" /> : undefined,
    }
  }
}

/** Imaging · Reports on the real API: one request for the whole page, and the workbook the queue makes. */
export function ReportsLive() {
  const t = useTranslations("imaging.reports")
  const tc = useTranslations("common")
  const tl = useTranslations("physiotherapy.plans")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.imaging")
  const ar = useLocale() === "ar"
  const canView = useHolds(TAB_PERMISSIONS["imaging.reports"])
  const exportAll = useHolds("imaging.export")
  const exportOwn = useHolds("imaging.export.own")
  const figures = useFigures()
  const [attempt, setAttempt] = React.useState(0)
  const [report, setReport] = React.useState<ApiImagingMonthReport | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    if (!canView) return
    const ctl = new AbortController()
    getImagingMonthReport(ctl.signal).then(
      (res) => setReport(res.data),
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [canView, attempt])

  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }

  const [exporting, setExporting] = React.useState(false)
  const leaving = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => leaving.current?.abort(), [])

  const exportBook = async () => {
    const asking = new AbortController()
    leaving.current = asking
    setExporting(true)
    try {
      const blob = await exportImagingMonthReport(ar ? "ar" : "en", asking.signal)
      if (asking.signal.aborted) return
      if (!blob) {
        toast.message(tl("exportLater"), { description: tl("exportLaterText") })
        return
      }
      const file = `imaging-report-${riyadhToday()}.xlsx`
      saveBlob(blob, file)
      toast.success(t("exported"), { description: file })
    } catch {
      if (asking.signal.aborted) return
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportBook() })
    } finally {
      if (!asking.signal.aborted) setExporting(false)
    }
  }

  return (
    <ImagingFrame
      actions={
        canView &&
        (exportAll || exportOwn) && (
          <Button variant="outline" disabled={exporting} onClick={() => void exportBook()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("imaging"), href: IMAGING_HREF }]} />
      {!canView ? (
        <NoAccessCard module="imaging" />
      ) : report ? (
        <ImagingReportView {...figures(report)} />
      ) : failed ? (
        <ImgCard title={t("month")}>
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-8"
            actions={
              <Button variant="outline" size="sm" onClick={retry}>
                {tc("actions.tryAgain")}
              </Button>
            }
          />
        </ImgCard>
      ) : (
        <Loading label={t("loading")} />
      )}
    </ImagingFrame>
  )
}

/** The page's shape while it loads: the tiles, the chart and the four lists. */
function Loading({ label }: { label: string }) {
  return (
    <div className="@container/lr flex min-w-0 flex-col gap-4 md:gap-6" role="status" aria-label={label}>
      <Skeleton className="h-52 w-full rounded-xl @4xl/lr:h-44" />
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 md:gap-6 @4xl/lr:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-72 w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
