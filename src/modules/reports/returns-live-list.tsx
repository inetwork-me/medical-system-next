"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { downloadReturnFile, getReturnFile, listOfficialReturns, type ApiOfficialReturn } from "@/lib/api"
import { saveBlob } from "@/lib/export/files"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import type { StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { riyadhDay } from "./library-live"
import { useB } from "./parts"
import { AUTHORITY } from "./returns-data"
import { appendReturns, dueOf, periodNumber, periodYear } from "./returns-live"
import { ReturnsView, type ReturnRow } from "./returns-view"

/** "Week 47" / "November" / "Q4 · Oct to Dec". A return's months are Gregorian, the authorities' reporting period. */
function usePeriodText() {
  const t = useTranslations("reports.returns.live")
  const dates = useDates()
  return ({ kind, code, from, to }: ApiOfficialReturn["period"]) => {
    if (kind === "month") return dates.g.monthName(from)
    if (kind === "week") return t("week", { n: periodNumber(code) })
    return t("quarter", { n: periodNumber(code), from: dates.g.month(from), to: dates.g.month(to) })
  }
}

/** Asks for the PDF until the queue has made it (about 90 seconds at most), then saves it. The server logs the download. */
async function fetchReturn(id: number, lang: "en" | "ar", alive: () => boolean) {
  for (let i = 0; i < 60 && alive(); i++) {
    const { data } = await getReturnFile(id, lang)
    if (data.status === "ready" && data.url) return { blob: await downloadReturnFile(data.url), name: data.file_name ?? `return-${id}.pdf` }
    if (data.status === "failed") break
    await new Promise((r) => setTimeout(r, i < 5 ? 500 : 1500))
  }
  throw new Error("return file not ready")
}

type Got = { rows: ApiOfficialReturn[]; page: number; last: number }

/**
 * Widget / Rep Official on the real session (REP-10). The API sends a page at a time; the design has no pager, so the next page is read
 * when the end of the list comes into view. Submitting waits for the authorities' connections and one return is not on the API yet
 * (REP-11): both stay visible and switched off (D49).
 */
export function LiveReturnsList() {
  const t = useTranslations("reports.returns")
  const tl = useTranslations("reports.returns.live")
  const tw = useTranslations("reports.ret.checks.rule")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const lang = useLocale() === "ar" ? "ar" : "en"
  const b = useB()
  const dates = useDates()
  const period = usePeriodText()
  const [got, setGot] = React.useState<Got | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [making, setMaking] = React.useState<number | null>(null)
  const mounted = React.useRef(true)
  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  React.useEffect(() => {
    const ctl = new AbortController()
    listOfficialReturns(1, ctl.signal).then(
      (res) => setGot({ rows: res.data, page: 1, last: res.meta.last_page }),
      () => {
        if (!ctl.signal.aborted) setFailed(true)
      }
    )
    return () => ctl.abort()
  }, [attempt])
  const reload = () => {
    setFailed(false)
    setGot(null)
    setMoreFailed(false)
    setAttempt((n) => n + 1)
  }

  // The next page, when the end of the list is near the screen.
  const end = React.useRef<HTMLDivElement>(null)
  const page = got?.page ?? 0
  const more = !!got && page < got.last && !moreFailed
  React.useEffect(() => {
    const el = end.current
    if (!more || !el) return
    const ctl = new AbortController()
    let asked = false
    const seen = new IntersectionObserver(
      (entries) => {
        if (asked || !entries.some((e) => e.isIntersecting)) return
        asked = true
        listOfficialReturns(page + 1, ctl.signal).then(
          (res) => setGot((g) => g && { rows: appendReturns(g.rows, res.data), page: page + 1, last: res.meta.last_page }),
          () => {
            if (!ctl.signal.aborted) setMoreFailed(true)
          }
        )
      },
      { rootMargin: "400px" }
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      ctl.abort()
    }
  }, [more, page])

  const download = async (r: ApiOfficialReturn) => {
    if (making !== null) return
    setMaking(r.id)
    try {
      const { blob, name } = await fetchReturn(r.id, lang, () => mounted.current)
      if (!mounted.current) return
      saveBlob(blob, name)
      toast.success(t("downloaded"), { description: t("downloadedText") })
    } catch {
      if (mounted.current) toast.error(tl("failed"), { description: tl("errorText"), retry: () => void download(r) })
    } finally {
      if (mounted.current) setMaking(null)
    }
  }

  const status = (r: ApiOfficialReturn): { text: string; tone: StatusTone } => {
    if (r.status === "submitted") return { text: t("status.submitted", { date: r.submitted_at ? dates.dayMonth(riyadhDay(new Date(r.submitted_at))) : "" }).trim(), tone: "success" }
    const base = t(`status.${r.status}`)
    const detail = r.status === "draft" && r.warnings > 0 ? tw("detail", { n: r.warnings }) : r.status === "ready" && r.cases !== null ? tl("cases", { n: r.cases }) : ""
    return { text: detail ? t("withDetail", { status: base, detail }) : base, tone: r.status === "collecting" ? "info" : "warning" }
  }

  const row = (r: ApiOfficialReturn): ReturnRow => {
    const when = dueOf(r)
    const date = dates.dayMonth(r.due_date)
    // The table has no branch column: the button's name says which branch's return it is.
    const where = r.branch ? b(r.branch.name) : tl("allBranches")
    const label = tl(`title.${r.authority}`, { period: tl("labelPeriod", { period: period(r.period), year: periodYear(r.period.code), where }) })
    return {
      id: r.id,
      name: tl(`name.${r.authority}`),
      to: b(AUTHORITY[r.authority].name),
      period: period(r.period),
      due: { text: when === "date" ? date : t(when), urgent: when !== "date", soon: when !== "date" },
      dueLine: when === "date" ? t("dueLine", { date }) : when === "today" ? tl("dueToday") : t("dueTomorrow"),
      status: status(r),
      action:
        r.status === "submitted" ? (
          <Button size="sm" variant="outline" onClick={() => void download(r)} loading={making === r.id} disabled={making !== null} aria-label={t("downloadLabel", { name: label })}>
            {t("download")}
          </Button>
        ) : r.can_sign ? (
          <UnavailableTip reason="thirdParty">
            <Button size="sm" disabled aria-label={t("submitLabel", { name: label })}>
              {t("submit")}
            </Button>
          </UnavailableTip>
        ) : (
          <UnavailableTip>
            <Button size="sm" variant="outline" disabled aria-label={t("openLabel", { name: label })}>
              {t("open")}
            </Button>
          </UnavailableTip>
        ),
    }
  }

  const body = failed ? (
    <EmptyState icon="danger" title={tl("error")} description={tl("errorText")} actions={<Button onClick={reload}>{tc("tryAgain")}</Button>} className="py-12" />
  ) : !got ? (
    <div className="flex flex-col" role="status" aria-label={tl("loading")}>
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonRow key={i} cells={[90, 110, 80, 110, 72]} />
      ))}
    </div>
  ) : got.rows.length === 0 ? (
    <EmptyState icon="document-text" title={tl("empty")} description={tl("emptyText")} className="py-12" />
  ) : undefined

  return (
    <ReturnsView rows={(got?.rows ?? []).map(row)} note={got?.rows.some((r) => r.can_sign) ? `${t("submit")}: ${ta("thirdParty")}` : undefined} body={body}>
      {more && (
        <div ref={end} role="status" aria-label={tl("loading")}>
          <SkeletonRow cells={[90, 110, 80, 110, 72]} />
        </div>
      )}
      {moreFailed && (
        <div role="alert" className="flex items-center gap-2 text-xs text-muted-foreground">
          {tl("moreFailed")}
          <Button size="sm" variant="outline" onClick={() => setMoreFailed(false)}>
            {tc("tryAgain")}
          </Button>
        </div>
      )}
      <span role="status" className="sr-only">
        {making !== null ? tl("preparing") : ""}
      </span>
    </ReturnsView>
  )
}
