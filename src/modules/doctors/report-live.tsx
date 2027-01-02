"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exportDoctorReport, getDoctorReport, onSessionEnded, type ApiDoctorReport, type ApiDoctorReportRow } from "@/lib/api"
import { saveBlob, stamp } from "@/lib/export/files"
import { TAB_PERMISSIONS } from "@/config/modules"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { doctorHref } from "./href"
import { loadAll } from "./load-all"
import { useSignedInPermission } from "./permissions"
import { FIRST, ReportBody, type ReportRow } from "./report"
import { DoctorsFrame } from "./frame"
import { useDoctorText } from "./text"

/** The most rows one request returns; Show more reads the rest in pages of this size. */
const PAGE = 100

const initialsOf = (name: string) => {
  const w = name.replace(/^(Dr\.|د\.)\s*/, "").split(/\s+/).filter(Boolean)
  return `${w[0]?.[0] ?? ""}${w.length > 1 ? (w.at(-1)?.[0] ?? "") : ""}`.toUpperCase()
}

/** Thousands of SAR with one decimal ("118.5"). */
const thousands = (sar: number) => (sar / 1000).toFixed(1)

/**
 * Doctors · Reports on the real session (DOC-05). One request reads the first 9 ranked doctors (the bars and the first rows) with the
 * total; Show more reads the rest, in pages. Export is built on the server and holds every ranked row. The period is the month so far,
 * which the server decides. Revenue is the doctor's invoices; the rating has no source yet (reviews are not built) and says so.
 */
export function LiveDoctorsReport() {
  const t = useTranslations("doctors.report")
  const tc = useTranslations("common.actions")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const { dates } = useDoctorText()
  const canView = useSignedInPermission([TAB_PERMISSIONS["doctors.reports"]])
  const canExport = useSignedInPermission(["doctors.doctor.export"])

  const [first, setFirst] = React.useState<ApiDoctorReport | null>(null)
  const [rest, setRest] = React.useState<ApiDoctorReportRow[] | null>(null)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [failed, setFailed] = React.useState<number | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    if (!canView) return
    const ctl = new AbortController()
    getDoctorReport(1, FIRST, ctl.signal)
      .then((res) => {
        setFailed(null)
        setRest(null)
        setFirst(res)
      })
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        setFailed(e instanceof ApiError ? e.status : 0)
      })
    const off = onSessionEnded(() => setFirst(null))
    return () => {
      ctl.abort()
      off()
    }
  }, [canView, attempt])

  const more = React.useCallback(
    function again() {
      if (rest !== null || loadingMore) return
      setLoadingMore(true)
      loadAll((n) => getDoctorReport(n, PAGE))
        .then(setRest)
        .catch(() => toast.error(t("loadFailed"), { description: t("loadFailedText"), retry: again }))
        .finally(() => setLoadingMore(false))
    },
    [rest, loadingMore, t]
  )

  const exportReport = async () => {
    const file = `doctors-report-${stamp()}.xlsx`
    try {
      saveBlob(await exportDoctorReport(locale === "ar" ? "ar" : "en"), file)
      toast.success(t("exported"), { description: t("exportedText", { file }) })
    } catch {
      toast.error(t("exportFailed"), { description: t("exportFailedText"), retry: () => void exportReport() })
    }
  }

  if (!canView || failed === 403) {
    return (
      <DoctorsFrame>
        <Widget title={t("compare")} className="p-4 md:p-5">
          <EmptyState icon="lock" title={t("noAccess")} description={t("noAccessText")} className="py-16" />
        </Widget>
      </DoctorsFrame>
    )
  }

  if (failed !== null) {
    return (
      <DoctorsFrame>
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
          <Icon name="warning-2" size={20} className="shrink-0 text-destructive" />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-sm font-medium">{t("loadFailed")}</p>
            <p className="text-xs text-muted-foreground">{t("loadFailedText")}</p>
          </div>
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            {tc("tryAgain")}
          </Button>
        </div>
      </DoctorsFrame>
    )
  }

  if (first === null) {
    return (
      <DoctorsFrame>
        <div aria-busy aria-live="polite" className="flex flex-col gap-4">
          <SkeletonCard className="h-64" />
          <div className="overflow-hidden rounded-lg border">
            {Array.from({ length: FIRST }).map((_, i) => (
              <SkeletonRow key={i} className="border-b last:border-0" />
            ))}
          </div>
        </div>
      </DoctorsFrame>
    )
  }

  const rows: ReportRow[] = (rest ?? first.data).map((r) => {
    const name = locale === "ar" ? r.name_ar : r.name_en
    return {
      key: String(r.id),
      name,
      nameEn: r.name_en,
      href: doctorHref(String(r.id)),
      initials: initialsOf(r.name_en),
      clinic: r.clinic ? (locale === "ar" ? r.clinic.short_ar : r.clinic.short_en) : "",
      visits: r.visits,
      utilisation: r.utilisation,
      consult: r.consult_minutes,
      noShow: r.no_show_pct,
      rating: r.rating === null ? null : String(r.rating),
      revenue: thousands(r.revenue),
    }
  })

  return (
    <ReportBody
      view={{
        rows,
        total: first.meta.total,
        range: dates.dayRange(first.meta.from, first.meta.to).replace(" – ", "–"),
        loadingMore,
        onMore: more,
        onExport: () => void exportReport(),
        canExport,
        ratingNote: ta("notAvailable"),
      }}
    />
  )
}
