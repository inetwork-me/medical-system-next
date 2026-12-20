"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { VBars } from "@/components/reports/parts"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { useAuthMode } from "@/components/shell/session"
import { CLINICS_TODAY, LONG_WAIT, MONTH_FROM } from "./data"
import { ClinicsFrame } from "./frame"
import { rowFromClinic, useLiveClinicReport, type ReportRow } from "./report-source"
import { useClinics } from "./store"
import { useClinicText } from "./text"

/** Utilisation under 60% shows in warning (design: ENT 22%). */
const LOW_USE = 60

function useExportReport(rows: ReportRow[]) {
  const t = useTranslations("clinics.report")
  const { b, min, locale } = useClinicText()
  return () => {
    const file = `clinics-report-${stamp()}.xlsx`
    const head = (["clinic", "visits", "utilisation", "wait", "noShow", "revenue"] as const).map((k) => t(`col.${k}`))
    const body = rows.map((c) => [
      b(c.name),
      String(c.visits),
      c.utilisation === null ? "—" : `${c.utilisation}%`,
      c.wait ? min(c.wait) : "—",
      c.noShow ? `${c.noShow}%` : "—",
      c.revenue === null ? "—" : t("revenue", { n: c.revenue }),
    ])
    saveBlob(xlsxBlob(head, body, { sheet: t("sheet"), rtl: locale === "ar" }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }
}

/**
 * Clinics · Reports: Widget / Clinics Report — "Visits by clinic" bars (month to date, the busiest clinic highlighted)
 * and "Clinic comparison" sorted by visits: table when wide (≥ 56rem: visits, utilisation bar, avg wait > 20 min in
 * warning, no-show, revenue), rows with a utilisation bar otherwise. Export (page action and card) downloads the table.
 * On the real session (CLN-11) the rows are the API's and Export needs the export permission; in the sample build they
 * come from the Clinics store. A figure the API has no data for shows "Not available yet" (D49).
 */
export function ClinicsReportPage() {
  const t = useTranslations("clinics.report")
  const tc = useTranslations("common.actions")
  const tn = useTranslations("common.availability")
  const { b, min, dates } = useClinicText()
  const live = useAuthMode() === "api"
  const src = useLiveClinicReport(live)
  const store = useClinics()
  const clinics = React.useMemo<ReportRow[]>(() => (live ? src.rows : store.filter((c) => !c.isNew).map(rowFromClinic)), [live, src.rows, store])
  const rows = React.useMemo(() => [...clinics].sort((a, z) => z.visits - a.visits), [clinics])
  const sampleExport = useExportReport(rows)
  const loading = live && src.state === "loading"
  const failed = live && src.state === "error"
  const exportReport = async () => {
    if (!live) return sampleExport()
    const file = `clinics-report-${stamp()}.xlsx`
    if (await src.exportXlsx()) toast.success(t("exported"), { description: t("exportedText", { file }) })
    else toast.error(t("exportFailed"), { description: t("loadFailedText"), retry: () => void exportReport() })
  }
  const peak = Math.max(...clinics.map((c) => c.visits), 1)
  const vmax = Math.max(1400, Math.ceil(peak / 350) * 350)
  const ticks = [4, 3, 2, 1, 0].map((i) => (vmax / 4) * i)
  const tick = (v: number) => (v >= 1000 ? `${Math.floor(v / 100) / 10}K` : String(v))
  // Latin percentage kept left-to-right inside Arabic text (LRI … PDI).
  const pct = (n: number) => `\u2066${n}%\u2069`
  const range = dates.dayRange(live ? (src.from ?? MONTH_FROM) : MONTH_FROM, live ? (src.to ?? CLINICS_TODAY) : CLINICS_TODAY).replace(" – ", "–")
  const canExport = !live || src.canExport
  const revenue = (n: number | null) => (n === null ? tn("notAvailable") : t("revenue", { n }))
  const used = (n: number | null) => (n === null ? tn("notAvailable") : pct(n))
  const exportBtn = canExport ? (
    <Button variant="outline" size="sm" className="shrink-0" onClick={() => void exportReport()} disabled={loading || failed}>
      <Icon name="export" size={16} />
      {t("export")}
    </Button>
  ) : undefined
  const problem = (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
      <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
      <Button variant="outline" size="sm" onClick={src.reload}>
        {tc("tryAgain")}
      </Button>
    </div>
  )
  return (
    <ClinicsFrame
      actions={
        canExport ? (
          <Button variant="outline" onClick={() => void exportReport()} disabled={loading || failed}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        ) : undefined
      }
    >
      <Widget title={t("chart")} description={range} className="gap-4 p-4 md:p-5">
        {loading ? (
          <Skeleton className="h-[180px] w-full rounded-lg" aria-hidden />
        ) : failed ? (
          problem
        ) : (
          <VBars
            values={clinics.map((c) => c.visits)}
            labels={clinics.map((c) => b(c.short))}
            vmax={vmax}
            ticks={ticks}
            tick={tick}
            highlight={clinics.findIndex((c) => c.visits === peak)}
            height={180}
            ariaLabel={t("chart")}
          />
        )}
      </Widget>
      <Widget title={t("compare")} description={t("sorted")} className="gap-4 p-4 md:p-5" action={exportBtn}>
        {loading ? (
          <div className="flex flex-col gap-2" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full rounded-md" />
            ))}
          </div>
        ) : failed ? (
          problem
        ) : (
          <div className="@container/rep">
            <div className="hidden overflow-hidden rounded-lg border @4xl/rep:block">
              <table className="w-full table-fixed text-sm">
                <thead className="bg-muted text-xs text-muted-foreground">
                  <tr className="h-10">
                    <th scope="col" className="ps-4 text-start font-medium">{t("col.clinic")}</th>
                    <th scope="col" className="w-23 px-3 text-start font-medium">{t("col.visits")}</th>
                    <th scope="col" className="w-38 px-3 text-start font-medium">{t("col.utilisation")}</th>
                    <th scope="col" className="w-23 px-3 text-start font-medium">{t("col.wait")}</th>
                    <th scope="col" className="w-23 px-3 text-start font-medium">{t("col.noShow")}</th>
                    <th scope="col" className="w-31 px-3 pe-4 text-start font-medium">{t("col.revenue")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((c) => (
                    <tr key={c.key}>
                      <td className="py-2.5 ps-4 font-medium">{b(c.name)}</td>
                      <td className="px-3 tabular-nums">{c.visits.toLocaleString("en")}</td>
                      <td className="px-3">
                        {c.utilisation === null ? (
                          <span className="text-xs text-muted-foreground">{tn("notAvailable")}</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Progress value={c.utilisation} tone={c.utilisation < LOW_USE ? "warning" : "default"} className="h-1.5 w-20" />
                            <span className="text-xs font-medium tabular-nums" dir="ltr">
                              {c.utilisation}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td className={cn("px-3 tabular-nums", c.wait !== null && c.wait > LONG_WAIT && "text-warning-soft-foreground")}>
                        {c.wait ? min(c.wait) : "—"}
                      </td>
                      <td className="px-3 tabular-nums">{c.noShow ? <bdi dir="ltr">{c.noShow}%</bdi> : "—"}</td>
                      <td className={cn("px-3 pe-4 tabular-nums", c.revenue === null && "text-xs text-muted-foreground")}>{revenue(c.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col divide-y @4xl/rep:hidden">
              {rows.map((c) => (
                <li key={c.key} className="flex flex-col gap-1.5 py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{b(c.name)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{t("visits", { n: c.visits.toLocaleString("en") })}</span>
                  </div>
                  {c.utilisation !== null ? <Progress value={c.utilisation} tone={c.utilisation < LOW_USE ? "warning" : "default"} className="h-1.5" /> : null}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {c.wait
                      ? t("line", { u: used(c.utilisation), w: min(c.wait), r: revenue(c.revenue) })
                      : t("lineNoWait", { u: used(c.utilisation), r: revenue(c.revenue) })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Widget>
    </ClinicsFrame>
  )
}
