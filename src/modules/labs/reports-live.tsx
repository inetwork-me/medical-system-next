"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { exportLabMonthReport, getLabMonthReport, type ApiLabMonthReport } from "@/lib/api"
import { TAB_PERMISSIONS } from "@/config/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { NoAccessCard } from "@/components/shell/permissions"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { LabFrame } from "./frame"
import { ltrRun } from "./parts"
import { reasonKey } from "./reject-live"
import { LabReportView, REASON_COLOR, dayLetters, type ReportFigures, type Tile } from "./reports"
import { LabCard } from "./samples"
import { riyadhToday, useHolds } from "./worklist-source"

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

/** The texts, tones and scales of the API's figures. */
function useFigures(): (r: ApiLabMonthReport) => ReportFigures {
  const t = useTranslations("labs.reports")
  const tr = useTranslations("labs.reject")
  const ar = useLocale() === "ar"
  const dates = useDates()
  return (r) => {
    const { tests, routine, stat, rejected, critical } = r
    const before = `${r.compared_with}-01`
    const change = tests.change_pct === null ? "—" : `${tests.change_pct > 0 ? "+" : ""}${tests.change_pct}%`
    const meets = (ok: boolean | null, good: Tile["tone"] = "success"): Tile["tone"] => (ok === null ? "muted" : ok ? good : "warning")
    const tiles: Tile[] = [
      { label: t("kpi.tests"), value: count(tests.done), line: t("kpi.testsDelta", { n: ltrRun(change), prev: dates.g.month(before) }), tone: (tests.change_pct ?? 0) > 0 ? "success" : "muted" },
      {
        label: t("kpi.tat"),
        value: routine.hours === null ? "—" : t("kpi.tatValue", { n: routine.hours }),
        line: t("kpi.tatTarget", { n: routine.target_hours }),
        tone: meets(routine.hours === null ? null : routine.hours <= routine.target_hours),
      },
      { label: t("kpi.stat"), value: percent(stat.pct), line: t("kpi.statTarget", { n: ltrRun(`${stat.target_pct}%`) }), tone: meets(stat.pct === null ? null : stat.pct >= stat.target_pct) },
      {
        label: t("kpi.rejected"),
        value: percent(rejected.pct),
        line: t("kpi.rejectedTarget", { n: ltrRun(`${rejected.target_pct}%`) }),
        tone: meets(rejected.pct === null ? null : rejected.pct <= rejected.target_pct, "muted"),
      },
      {
        label: t("kpi.critical"),
        value: `${count(critical.on_time)} / ${count(critical.total)}`,
        line: critical.late_minutes === null ? t("kpi.criticalLateOnly", { n: critical.late }) : t("kpi.criticalLate", { n: critical.late, min: critical.late_minutes }),
        tone: meets(critical.total === 0 ? null : critical.late === 0),
      },
    ]
    const letters = dayLetters(ar)
    const top = r.top_tests.map((x) => ({ key: x.code, label: ar ? x.name_ar : x.name_en, value: count(x.tests), amount: x.tests }))
    const reasons = r.reasons.map((x) => ({ key: x.reason, label: tr(reasonKey(x.reason)), value: count(x.samples), amount: x.samples, color: REASON_COLOR[x.reason] }))
    return {
      tiles,
      top,
      reasons,
      rejectedTotal: rejected.samples,
      // The figures are a Gregorian month, whatever the main calendar is.
      range: dates.g.dayRange(r.from, r.to).replace(/\s*[–-]\s*/, "–"),
      prev: dates.g.monthName(before),
      perDay: r.per_day.map((x) => x.tests),
      days: r.per_day.map((x) => letters[new Date(`${x.day}T00:00:00Z`).getUTCDay()] ?? ""),
      today: r.per_day.findIndex((x) => x.day === r.today),
      max: {
        perDay: scaleEnd(Math.max(...r.per_day.map((x) => x.tests), 1)),
        top: Math.max(...top.map((x) => x.amount), 1) * 1.07,
        reasons: Math.max(...reasons.map((x) => x.amount), 1) * 1.05,
      },
    }
  }
}

/** Lab · Reports on the real API: one request for the whole page, and the workbook from the server. */
export function ReportsLive() {
  const t = useTranslations("labs.reports")
  const tc = useTranslations("common")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.lab")
  const ar = useLocale() === "ar"
  const canView = useHolds(TAB_PERMISSIONS["lab.reports"])
  const canExport = useHolds("lab.reports.export")
  const figures = useFigures()
  const [attempt, setAttempt] = React.useState(0)
  const [report, setReport] = React.useState<ApiLabMonthReport | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    if (!canView) return
    const ctl = new AbortController()
    getLabMonthReport(ctl.signal).then(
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

  const exportBook = async () => {
    try {
      const file = `lab-report-${riyadhToday()}.xlsx`
      saveBlob(await exportLabMonthReport(ar ? "ar" : "en"), file)
      toast.success(t("exported"), { description: file })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportBook() })
    }
  }

  return (
    <LabFrame
      actions={
        canView &&
        canExport && (
          <Button variant="outline" onClick={() => void exportBook()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <PageTitle title={tt("reports")} crumbs={[{ label: tn("lab"), href: "/lab" }]} />
      {!canView ? (
        <NoAccessCard module="reports" />
      ) : report ? (
        <LabReportView {...figures(report)} />
      ) : failed ? (
        <LabCard title={t("month")}>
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
        </LabCard>
      ) : (
        <Loading label={t("loading")} />
      )}
    </LabFrame>
  )
}

/** The page's shape while it loads: the tiles, the chart and the two lists. */
function Loading({ label }: { label: string }) {
  return (
    <div className="@container/lr flex min-w-0 flex-col gap-4 md:gap-6" role="status" aria-label={label}>
      <Skeleton className="h-52 w-full rounded-xl @4xl/lr:h-44" />
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 md:gap-6 @4xl/lr:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </div>
  )
}
