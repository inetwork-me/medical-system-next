"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { exportPhysioMonthReport, getPhysioMonthReport, type ApiPhysioMonthReport } from "@/lib/api"
import { TAB_PERMISSIONS } from "@/config/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday, useHolds } from "@/modules/labs/worklist-source"
import { PhysioFrame } from "./frame"
import { PHYSIO_HREF, PLANS_HREF } from "./href"
import { PtCard, ltrRun } from "./parts"
import { PhysioReportView, REASON_COLOR, dayLetters, type ReportFigures, type Tile } from "./reports"

/** Sunday to Thursday, the week the text under "Sessions per day" names. */
const USUAL_WEEK = "0,1,2,3,4"

const count = (v: number) => v.toLocaleString("en-US")
const percent = (v: number | null) => (v === null ? "—" : `${v}%`)
const meets = (ok: boolean | null, good: Tile["tone"] = "success"): Tile["tone"] => (ok === null ? "muted" : ok ? good : "warning")

/** The end of the bars' scale: the first round number that is above the tallest bar and gives four even steps. */
function scaleEnd(max: number) {
  let unit = 1
  for (;;) {
    for (const step of [1, 2, 5]) if (step * unit * 4 >= max) return step * unit * 4
    unit *= 10
  }
}

const longest = (rows: { amount: number }[]) => Math.max(...rows.map((x) => x.amount), 1) * 1.03

/** The texts, tones and scales of the API's figures. */
function useFigures(): (r: ApiPhysioMonthReport) => ReportFigures {
  const t = useTranslations("physiotherapy.reports")
  const ar = useLocale() === "ar"
  const dates = useDates()
  return (r) => {
    const { sessions, attendance, signed, missed, goals } = r
    const prev = dates.month(r.compared_from)
    const change = sessions.change_pct === null ? "—" : `${sessions.change_pct > 0 ? "+" : ""}${sessions.change_pct}%`
    const target = (n: number) => t("kpi.target", { n: ltrRun(`${n}%`) })
    const tiles: Tile[] = [
      { label: t("kpi.sessions"), value: sessions.done === 0 ? "—" : count(sessions.done), line: t("kpi.vs", { n: ltrRun(change), prev }), tone: (sessions.change_pct ?? 0) > 0 ? "success" : "muted" },
      { label: t("kpi.attendance"), value: percent(attendance.pct), line: target(attendance.target_pct), tone: meets(attendance.pct === null ? null : attendance.pct >= attendance.target_pct) },
      { label: t("kpi.signed"), value: percent(signed.pct), line: target(signed.target_pct), tone: meets(signed.pct === null ? null : signed.pct >= signed.target_pct) },
      { label: t("kpi.missed"), value: percent(missed.pct), line: t("kpi.under", { n: ltrRun(`${missed.target_pct}%`) }), tone: meets(missed.pct === null ? null : missed.pct < missed.target_pct, "muted") },
      {
        label: t("kpi.goals"),
        value: goals.plans === 0 ? "—" : `${count(goals.reaching)} / ${count(goals.plans)}`,
        line: t("kpi.slow", { n: goals.slow }),
        tone: meets(goals.plans === 0 ? null : goals.slow === 0),
        href: PLANS_HREF,
      },
    ]
    const letters = dayLetters(ar)
    const conditions = r.conditions.map((x) => ({ key: x.code ?? "other", label: (ar ? x.name_ar : x.name_en) ?? t("other"), value: count(x.sessions), amount: x.sessions }))
    const reasons = r.reasons.map((x) => ({
      key: x.reason ?? "other",
      label: x.reason ? t(`reason.${x.reason}`) : t("other"),
      value: count(x.sessions),
      amount: x.sessions,
      color: x.reason ? REASON_COLOR[x.reason] : undefined,
    }))
    const perDay = r.per_day.map((x) => x.sessions)
    return {
      tiles,
      conditions,
      reasons,
      missedTotal: missed.total,
      range: dates.dayRange(r.from, r.to).replace(/\s*[–-]\s*/, "–"),
      prev,
      perDay,
      days: r.per_day.map((x) => letters[new Date(`${x.day}T00:00:00Z`).getUTCDay()] ?? ""),
      // The working days of the clinic; the text names them only when they are the usual ones.
      perDayText: t(r.weekdays.join() === USUAL_WEEK ? "perDayText" : "perDayTextAny"),
      max: { perDay: scaleEnd(Math.max(...perDay, 1)), conditions: longest(conditions), reasons: longest(reasons) },
      empty: { perDay: perDay.every((n) => n === 0), conditions: sessions.done === 0, reasons: sessions.done + missed.total === 0 },
    }
  }
}

/** Physiotherapy · Reports on the real API: one request for the whole page, and the CSV file from the server. */
export function ReportsLive() {
  const t = useTranslations("physiotherapy.reports")
  const tc = useTranslations("common")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.physiotherapy")
  const ar = useLocale() === "ar"
  const canView = useHolds(TAB_PERMISSIONS["physiotherapy.reports"])
  const exportAll = useHolds("physiotherapy.export")
  const exportOwn = useHolds("physiotherapy.export.own")
  const figures = useFigures()
  const [attempt, setAttempt] = React.useState(0)
  const [report, setReport] = React.useState<ApiPhysioMonthReport | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    if (!canView) return
    const ctl = new AbortController()
    getPhysioMonthReport(ctl.signal).then(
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

  const exportFile = async () => {
    try {
      const file = `physiotherapy-report-${riyadhToday()}.csv`
      saveBlob(await exportPhysioMonthReport(ar ? "ar" : "en"), file)
      toast.success(t("exported"), { description: file })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportFile() })
    }
  }

  return (
    <PhysioFrame
      actions={
        canView &&
        (exportAll || exportOwn) && (
          <Button variant="outline" onClick={() => void exportFile()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("physiotherapy"), href: PHYSIO_HREF }]} />
      {!canView ? (
        <NoAccessCard module="physiotherapy" tab="reports" />
      ) : report ? (
        <PhysioReportView {...figures(report)} />
      ) : failed ? (
        <PtCard title={t("month")}>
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
        </PtCard>
      ) : (
        <Loading label={t("loading")} />
      )}
    </PhysioFrame>
  )
}

/** The page's shape while it loads: the tiles, the chart and the two lists. */
function Loading({ label }: { label: string }) {
  return (
    <div className="@container/pr flex min-w-0 flex-col gap-4 md:gap-6" role="status" aria-label={label}>
      <Skeleton className="h-52 w-full rounded-xl @4xl/pr:h-44" />
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 md:gap-6 @4xl/pr:grid-cols-2">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-72 w-full rounded-xl" />
        ))}
      </div>
    </div>
  )
}
