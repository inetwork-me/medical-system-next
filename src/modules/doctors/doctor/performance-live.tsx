"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { ApiError, getDoctorPerformance, type ApiDoctorPerformance, type ApiDoctorPerformanceMeasure } from "@/lib/api"
import { VBars } from "@/components/reports/parts"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useSignedInPermission } from "../permissions"
import { ltr, useDoctorText } from "../text"
import { DoctorPage, LiveDoctorHeader, useDoctorKey } from "./frame"

/*
 * Doctor page · Performance on the real session (DOC-09). The same cards as the sample (performance.tsx), read in one request:
 * Visits per month (six months, this month marked), Patient reviews, and "Compared with <clinic>" (the month so far).
 * Reviews have no source yet, so that card stays on the screen and says "Not available yet" (D49), and so do Follow-ups that return
 * and Rating, which wait for follow-up dates and reviews. Revenue is a money figure: the API leaves it out for a reader without the
 * Reports permission (D16), and the row is then not shown.
 */

type Load = { key: number | null; data: ApiDoctorPerformance | null; failed: number | null }

function usePerformance(doctor: number | null, enabled: boolean) {
  const [state, setState] = React.useState<Load>({ key: null, data: null, failed: null })
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (doctor === null || !enabled) return
    const ctl = new AbortController()
    getDoctorPerformance(doctor, ctl.signal)
      .then((res) => setState({ key: doctor, data: res.data, failed: null }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setState({ key: doctor, data: null, failed: e instanceof ApiError ? e.status : 0 })
      })
    return () => ctl.abort()
  }, [doctor, enabled, attempt])

  const current = state.key === doctor ? state : { key: doctor, data: null, failed: null }
  return {
    data: current.data,
    failed: current.failed,
    reload: () => {
      setState({ key: null, data: null, failed: null })
      setAttempt((n) => n + 1)
    },
  }
}

/** A top for the chart that is a round number above the tallest bar (and 8 when every bar is empty). */
function chartMax(values: number[]) {
  const top = Math.max(0, ...values)
  if (top === 0) return 8
  const unit = 10 ** Math.floor(Math.log10(top)) / 2
  return Math.max(4, Math.ceil(top / unit) * unit)
}

export function LivePerformance() {
  const key = useDoctorKey()
  const doctor = /^\d+$/.test(key) ? Number(key) : null
  const t = useTranslations("doctors.perf")
  const tp = useTranslations("doctors.page")
  const tc = useTranslations("common.actions")
  const canView = useSignedInPermission(["doctors.performance.view"])
  const { data, failed, reload } = usePerformance(doctor, canView)

  if (doctor === null || failed === 404) {
    return (
      <DoctorPage>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="people" title={tp("notFoundTitle")} description={tp("notFoundText")} className="py-16" />
        </div>
      </DoctorPage>
    )
  }
  if (!canView || failed === 403) {
    return (
      <DoctorPage>
        <div className="rounded-xl border bg-card">
          <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
        </div>
      </DoctorPage>
    )
  }
  if (failed !== null) {
    return (
      <DoctorPage>
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">{t("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
          </div>
          <Button variant="outline" onClick={reload}>
            {tc("tryAgain")}
          </Button>
        </div>
      </DoctorPage>
    )
  }
  if (!data) {
    return (
      <DoctorPage>
        <div aria-busy aria-live="polite" className="flex flex-col gap-4 @5xl/pf:gap-6">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
            <Skeleton className="h-60 rounded-xl" />
            <Skeleton className="h-60 rounded-xl" />
          </div>
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </DoctorPage>
    )
  }

  return (
    <>
      <LiveDoctorHeader name={{ en: data.doctor.name_en, ar: data.doctor.name_ar }} doctorKey={key} />
      <DoctorPage>
        <div className="@container/pf flex flex-col gap-4 @5xl/pf:gap-6">
          <div className="grid grid-cols-1 gap-4 @5xl/pf:grid-cols-[minmax(0,1fr)_22.5rem] @5xl/pf:items-start @5xl/pf:gap-6">
            <Visits data={data} />
            <Reviews data={data} />
          </div>
          <Compare data={data} />
        </div>
      </DoctorPage>
    </>
  )
}

function Visits({ data }: { data: ApiDoctorPerformance }) {
  const t = useTranslations("doctors.perf")
  const { dates } = useDoctorText()
  const months = data.months
  const values = months.map((m) => m.visits)
  const labels = months.map((m) => dates.g.month(`${m.month}-15`))
  const current = Math.max(0, months.findIndex((m) => m.current))
  const range = `${labels[0]} – ${dates.g.monthYear(`${months[months.length - 1].month}-15`)}`
  const vmax = chartMax(values)
  return (
    <Widget title={t("chart")} description={t("chartText", { range, month: labels[current] })} className="gap-4 p-4 md:p-5">
      <div className="hidden @lg/widget:block">
        <VBars values={values} labels={labels} vmax={vmax} highlight={current} height={180} ariaLabel={t("chart")} />
      </div>
      <div className="@lg/widget:hidden">
        <VBars values={values} labels={labels} vmax={vmax} highlight={current} height={140} ariaLabel={t("chart")} />
      </div>
    </Widget>
  )
}

function Reviews({ data }: { data: ApiDoctorPerformance }) {
  const t = useTranslations("doctors.perf")
  const ta = useTranslations("common.availability")
  const { dates } = useDoctorText()
  const { reviews } = data
  return (
    <Widget
      title={t("reviews")}
      description={reviews.available && reviews.rating !== null && reviews.count !== null ? ltr(t("reviewsText", { rating: reviews.rating.toFixed(1), n: reviews.count })) : ta("notAvailable")}
      className="gap-2 p-4 md:p-5"
    >
      {reviews.items.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{ta("notAvailable")}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {reviews.items.map((r, i) => (
            <li key={i} className="flex flex-col gap-1 py-3 first:pt-1 last:pb-0">
              <span className="text-xs tracking-wider text-warning" role="img" aria-label={t("stars", { n: r.stars })}>
                {"★".repeat(r.stars)}
                {"☆".repeat(5 - r.stars)}
              </span>
              <p className="text-sm text-foreground">{r.text}</p>
              <span className="text-xs text-muted-foreground tabular-nums">{t("by", { by: r.by, date: dates.dayMonth(r.date) })}</span>
            </li>
          ))}
        </ul>
      )}
    </Widget>
  )
}

const KEY = {
  visits: "visits",
  consult: "consult",
  wait: "wait",
  no_show: "noShow",
  return: "return",
  rating: "rating",
  revenue: "revenue",
} as const satisfies Record<ApiDoctorPerformanceMeasure["key"], string>

function Compare({ data }: { data: ApiDoctorPerformance }) {
  const t = useTranslations("doctors.perf")
  const tm = useTranslations("doctors.month")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const { dates } = useDoctorText()
  const name = data.clinic ? (locale === "ar" ? data.clinic.name_ar || data.clinic.name_en : data.clinic.name_en || data.clinic.name_ar) : ""
  const doctorName = locale === "ar" ? data.doctor.name_ar || data.doctor.name_en : data.doctor.name_en || data.doctor.name_ar
  const short = `${locale === "ar" ? "د." : "Dr."} ${doctorName.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/)[0] ?? ""}`.trim()

  const show = (m: ApiDoctorPerformanceMeasure, n: number | null) => {
    if (n === null) return "—"
    switch (m.key) {
      case "visits":
        return n.toLocaleString("en")
      case "consult":
      case "wait":
        return tm("min", { n })
      case "no_show":
      case "return":
        return `${n}%`
      case "rating":
        return n.toFixed(1)
      case "revenue":
        return t("revenueValue", { n: (n / 1000).toFixed(1) })
    }
  }
  const tone = { better: "success", worse: "warning", same: "neutral" } as const

  return (
    <Widget
      title={t("compare", { clinic: name })}
      description={ltr(t("compareText", { range: dates.dayRange(data.compare.from, data.compare.to).replace(" – ", "–"), n: data.compare.doctors }))}
      className="gap-4 p-4 md:p-5"
    >
      <div className="hidden overflow-hidden rounded-lg border @4xl/widget:block">
        <table className="w-full table-fixed text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr className="h-10">
              <th scope="col" className="ps-4 text-start font-medium">{t("col.measure")}</th>
              <th scope="col" className="w-38 px-3 text-start font-medium">{short}</th>
              <th scope="col" className="w-38 px-3 text-start font-medium">{t("col.clinic")}</th>
              <th scope="col" className="w-38 px-3 pe-4 text-start font-medium">{t("col.diff")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.compare.measures.map((x) => (
              <tr key={x.key} className="h-10">
                <th scope="row" className="ps-4 text-start font-medium">{t(`m.${KEY[x.key]}`)}</th>
                <td className="px-3 tabular-nums">{ltr(show(x, x.mine))}</td>
                <td className="px-3 text-muted-foreground tabular-nums">{ltr(show(x, x.clinic))}</td>
                <td className="px-3 pe-4">
                  {x.result ? <StatusBadge tone={tone[x.result]}>{t(x.result)}</StatusBadge> : x.key === "return" || x.key === "rating" ? <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col divide-y @4xl/widget:hidden">
        {data.compare.measures.map((x) => (
          <li key={x.key} className="flex items-center gap-2.5 py-2.5">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{t(`m.${KEY[x.key]}`)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{ltr(t("clinicValue", { v: show(x, x.clinic) }))}</span>
              {(x.key === "return" || x.key === "rating") && x.result === null && <span className="text-xs text-muted-foreground">{ta("notAvailable")}</span>}
            </div>
            <span
              className={cn("text-sm font-medium tabular-nums", x.result === "better" ? "text-success" : x.result === "worse" ? "text-warning-soft-foreground" : "text-foreground")}
              aria-label={x.result ? `${show(x, x.mine)} · ${t(x.result)}` : show(x, x.mine)}
            >
              {ltr(show(x, x.mine))}
            </span>
          </li>
        ))}
      </ul>
    </Widget>
  )
}
