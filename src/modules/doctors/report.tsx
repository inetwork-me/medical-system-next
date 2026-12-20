"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { VBars } from "@/components/reports/parts"
import { Link } from "@/i18n/navigation"
import { useAuthMode } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useClinics } from "@/modules/clinics/store"
import { DOCTORS_TODAY, type Doctor } from "./data"
import { DoctorsFrame } from "./frame"
import { DoctorName } from "./link"
import { LiveDoctorsReport } from "./report-live"
import { useDoctors } from "./store"
import { useDoctorText } from "./text"

const MONTH_FROM = "2026-11-01"
/** Utilisation under 60% shows in warning (design: Dr. Tariq Hamdan 34%), like the Clinics report. */
const LOW_USE = 60
/** Rows (and bars) shown before "Show more" — the design's 9. */
export const FIRST = 9
// Latin figures kept left-to-right inside Arabic text (LRI … PDI).
const iso = (s: string) => `⁦${s}⁩`
const firstName = (name: string) => name.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/)[0]

/** One ranked doctor as the page shows it, from the sample roster or from the API. A null figure shows a dash. */
export type ReportRow = {
  key: string
  name: string
  /** English name: the sample roster links by it. */
  nameEn: string
  /** Where the name goes (the doctor's Overview); null leaves plain text. */
  href: string | null
  initials: string
  clinic: string
  visits: number
  utilisation: number | null
  consult: number | null
  noShow: number | null
  /** "4.8", or null when there is no rating. */
  rating: string | null
  /** Thousands of SAR, one decimal, or null. */
  revenue: string | null
}

export type ReportView = {
  /** Every ranked row loaded so far, busiest first. */
  rows: ReportRow[]
  /** Ranked doctors in all (more than `rows` until Show more has read the rest). */
  total: number
  /** The period shown under the chart title. */
  range: string
  /** Show more is asked for: the rest of the rows are being read. */
  loadingMore?: boolean
  onMore?: () => void
  onExport: () => void
  canExport: boolean
  /** The rating has no source on the real session: its cells say so on hover. */
  ratingNote?: string
}

/**
 * Doctors · Reports (Widget / Doctors Report, Wide | Compact): "Visits by doctor" bars for the period (first names when wide,
 * initials when compact; the busiest highlighted) and "Doctor comparison" sorted by visits — table when wide (doctor, clinic, visits,
 * utilisation bar, average consult, no-show, rating, revenue), rows with a utilisation bar otherwise. Every active doctor with
 * visits is ranked; the first 9 show, then "Show more". Export (page action and card) downloads the whole table.
 */
export function DoctorsReportPage() {
  return useAuthMode() === "api" ? <LiveDoctorsReport /> : <SampleReport />
}

function SampleReport() {
  const t = useTranslations("doctors.report")
  const { b, dates, locale } = useDoctorText()
  const clinics = useClinics()
  const short = (d: Doctor) => {
    const c = clinics.find((x) => x.key === d.clinic)
    return c ? b(c.short) : ""
  }
  const doctors = useDoctors()
    .filter((d) => d.active && d.month.visits > 0)
    .sort((a, z) => z.month.visits - a.month.visits)
  const rows: ReportRow[] = doctors.map((d) => ({
    key: d.key,
    name: b(d.name),
    nameEn: d.name.en,
    href: null,
    initials: d.initials,
    clinic: short(d),
    visits: d.month.visits,
    utilisation: d.month.utilisation,
    consult: d.month.consult,
    noShow: d.month.noShow,
    rating: d.month.rating && d.month.rating !== "–" ? d.month.rating : null,
    revenue: String(d.month.revenue),
  }))

  const exportReport = () => {
    const file = `doctors-report-${stamp()}.xlsx`
    const head = (["doctor", "clinic", "visits", "utilisation", "consult", "noShow", "rating", "revenue"] as const).map((k) => t(`col.${k}`))
    const body = doctors.map((d, i) => [
      rows[i].name,
      rows[i].clinic,
      String(d.month.visits),
      `${d.month.utilisation}%`,
      t("min", { n: d.month.consult }),
      `${d.month.noShow.toFixed(1)}%`,
      d.month.rating,
      t("revenue", { n: d.month.revenue }),
    ])
    saveBlob(xlsxBlob(head, body, { sheet: t("sheet"), rtl: locale === "ar" }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }

  return <ReportBody view={{ rows, total: rows.length, range: dates.dayRange(MONTH_FROM, DOCTORS_TODAY).replace(" – ", "–"), onExport: exportReport, canExport: true }} />
}

/** The page: the frame, the chart card and the comparison card, for any source of rows. */
export function ReportBody({ view }: { view: ReportView }) {
  const t = useTranslations("doctors.report")
  const [all, setAll] = React.useState(false)
  const { rows, total } = view
  const shown = all ? rows : rows.slice(0, FIRST)
  const bars = rows.slice(0, FIRST)
  const peak = Math.max(...bars.map((d) => d.visits), 1)
  const vmax = Math.max(500, Math.ceil(peak / 125) * 125)
  const ticks = [4, 3, 2, 1, 0].map((i) => (vmax / 4) * i)
  const dash = "—"
  const pct = (n: number | null) => (n === null ? dash : `${n}%`)
  const noShow = (n: number | null) => (n === null ? dash : `${n.toFixed(1)}%`)
  const rating = (d: ReportRow) => (d.rating ? `★ ${d.rating}` : dash)
  const consult = (n: number | null) => (n === null ? dash : t("min", { n }))
  const revenue = (d: ReportRow) => (d.revenue === null ? dash : t("revenue", { n: d.revenue }))
  const initialsOf = (d: ReportRow) => d.initials

  const toggle = () => {
    if (!all && rows.length < total) view.onMore?.()
    setAll((v) => !v)
  }
  const exportBtn = view.canExport ? (
    <Button variant="outline" size="sm" className="shrink-0" onClick={view.onExport}>
      <Icon name="export" size={16} />
      {t("export")}
    </Button>
  ) : undefined
  const bar = (u: number | null, className: string) =>
    u === null ? <span className="text-xs text-muted-foreground">{dash}</span> : <Progress value={u} tone={u < LOW_USE ? "warning" : "default"} className={className} aria-hidden />
  const name = (d: ReportRow, className: string) =>
    d.href ? (
      <LinkedName href={d.href} className={className}>
        {d.name}
      </LinkedName>
    ) : (
      <DoctorName en={d.nameEn} className={className}>
        {d.name}
      </DoctorName>
    )

  return (
    <DoctorsFrame
      actions={
        view.canExport ? (
          <Button variant="outline" onClick={view.onExport}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        ) : undefined
      }
    >
      <Widget title={t("chart")} description={view.range} className="gap-4 p-4 md:p-5">
        {bars.length === 0 ? (
          <EmptyState icon="chart-2" title={t("empty")} className="py-10" />
        ) : (
          <div className="@container/bars">
            {(["wide", "compact"] as const).map((v) => (
              <div key={v} className={v === "wide" ? "hidden @3xl/bars:block" : "@3xl/bars:hidden"}>
                <VBars
                  values={bars.map((d) => d.visits)}
                  labels={bars.map((d) => (v === "wide" ? firstName(d.name) : initialsOf(d)))}
                  vmax={vmax}
                  ticks={ticks}
                  highlight={0}
                  height={v === "wide" ? 170 : 130}
                  ariaLabel={t("chart")}
                />
              </div>
            ))}
          </div>
        )}
      </Widget>

      <Widget title={t("compare")} description={t("sorted")} className="gap-4 p-4 md:p-5" action={exportBtn}>
        <div className="@container/rep flex flex-col gap-2">
          <div className="hidden overflow-hidden rounded-lg border @4xl/rep:block">
            <table className="w-full table-fixed text-sm">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr className="h-10">
                  <th scope="col" className="ps-4 text-start font-medium">{t("col.doctor")}</th>
                  <th scope="col" className="w-28 px-3 text-start font-medium">{t("col.clinic")}</th>
                  <th scope="col" className="w-20 px-3 text-start font-medium">{t("col.visits")}</th>
                  <th scope="col" className="w-38 px-3 text-start font-medium">{t("col.utilisation")}</th>
                  <th scope="col" className="w-28 px-3 text-start font-medium">{t("col.consult")}</th>
                  <th scope="col" className="w-23 px-3 text-start font-medium">{t("col.noShow")}</th>
                  <th scope="col" className="w-20 px-3 text-start font-medium">{t("col.rating")}</th>
                  <th scope="col" className="w-31 px-3 pe-4 text-start font-medium">{t("col.revenue")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((d) => (
                  <tr key={d.key} className="h-13">
                    <td className="ps-4">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar size="sm">
                          <AvatarFallback>{d.initials}</AvatarFallback>
                        </Avatar>
                        {name(d, "truncate font-medium")}
                      </div>
                    </td>
                    <td className="truncate px-3 text-muted-foreground">{d.clinic}</td>
                    <td className="px-3 tabular-nums">{d.visits.toLocaleString("en")}</td>
                    <td className="px-3">
                      <div className="flex items-center gap-2">
                        {bar(d.utilisation, "h-1.5 w-26")}
                        {d.utilisation !== null && (
                          <span className="w-9 text-end text-xs tabular-nums" dir="ltr">
                            {d.utilisation}%
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 tabular-nums">{consult(d.consult)}</td>
                    <td className="px-3 tabular-nums">
                      <bdi dir="ltr">{noShow(d.noShow)}</bdi>
                    </td>
                    <td className="px-3 tabular-nums" title={d.rating ? undefined : view.ratingNote}>
                      <bdi dir="ltr">{rating(d)}</bdi>
                    </td>
                    <td className="px-3 pe-4 tabular-nums">{revenue(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col divide-y @4xl/rep:hidden">
            {shown.map((d) => (
              <li key={d.key} className="flex flex-col gap-2 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  {name(d, "truncate text-sm font-medium")}
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{t("visits", { n: d.visits.toLocaleString("en") })}</span>
                </div>
                {bar(d.utilisation, "h-1.5")}
                <span className="text-xs text-muted-foreground tabular-nums" title={d.rating ? undefined : view.ratingNote}>
                  {t("line", { u: iso(pct(d.utilisation)), m: d.consult ?? dash, r: iso(d.rating ?? dash) })}
                </span>
              </li>
            ))}
          </ul>
          {total > FIRST && (
            <Button variant="outline" size="sm" className="self-center" disabled={view.loadingMore} onClick={toggle}>
              {all ? t("showLess") : t("showMore", { n: total - FIRST })}
              <Icon name={all ? "arrow-up-1" : "arrow-down"} size={16} />
            </Button>
          )}
        </div>
      </Widget>
    </DoctorsFrame>
  )
}

/** A doctor's name that opens their Overview (the real session knows the doctor's id). */
function LinkedName({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={`${className ?? ""} rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50`}>
      {children}
    </Link>
  )
}
