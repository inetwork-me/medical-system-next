"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { listOfficialReturns, type ApiOfficialReturn } from "@/lib/api"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import type { StatusTone } from "@/components/ds/status-badge"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Link } from "@/i18n/navigation"
import { riyadhDay } from "./library-live"
import { returnHref } from "./href"
import { useB } from "./parts"
import { useReturnFile, useReturnPeriod } from "./return-live-parts"
import { AUTHORITY } from "./returns-data"
import { appendReturns, dueOf, periodYear } from "./returns-live"
import { ReturnsView, type ReturnRow } from "./returns-view"

type Got = { rows: ApiOfficialReturn[]; page: number; last: number; total: number }

/**
 * Widget / Rep Official on the real session (REP-10). The API sends a page at a time; the design has no pager, so "Show more" adds
 * the next one (D84). Submitting waits for the authorities' connections: it stays visible and switched off (D49). A return opens from its name, where it is signed off (REP-11).
 */
export function LiveReturnsList() {
  const t = useTranslations("reports.returns")
  const tl = useTranslations("reports.returns.live")
  const tw = useTranslations("reports.ret.checks.rule")
  const ta = useTranslations("common.availability")
  const tc = useTranslations("common.actions")
  const b = useB()
  const dates = useDates()
  const period = useReturnPeriod().short
  const { making, download } = useReturnFile()
  const [got, setGot] = React.useState<Got | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [moreFailed, setMoreFailed] = React.useState(false)
  const [adding, setAdding] = React.useState(false)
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
      (res) => setGot({ rows: res.data, page: 1, last: res.meta.last_page, total: res.meta.total }),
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

  const rest = !!got && got.page < got.last
  const showMore = () => {
    if (!got || adding) return
    const page = got.page + 1
    setMoreFailed(false)
    setAdding(true)
    listOfficialReturns(page)
      .then(
        (res) => {
          if (mounted.current) setGot((g) => g && { rows: appendReturns(g.rows, res.data), page, last: res.meta.last_page, total: res.meta.total })
        },
        () => {
          if (mounted.current) setMoreFailed(true)
        }
      )
      .finally(() => {
        if (mounted.current) setAdding(false)
      })
  }

  const status = (r: ApiOfficialReturn): { text: string; tone: StatusTone } => {
    if (r.status === "submitted") return { text: t("status.submitted", { date: r.submitted_at ? dates.dayMonth(riyadhDay(new Date(r.submitted_at))) : "" }).trim(), tone: "success" }
    const base = t(`status.${r.status}`)
    const detail = r.status === "draft" && r.warnings > 0 ? tw("detail", { n: r.warnings }) : r.status === "ready" && r.cases !== null ? tl("cases", { n: r.cases }) : ""
    return { text: detail ? t("withDetail", { status: base, detail }) : base, tone: r.status === "collecting" ? "info" : r.status === "signed" ? "success" : "warning" }
  }

  // The MOH return still to sign off (the guided workflow opens it).
  const moh = got?.rows.find((r) => r.authority === "MOH" && r.status !== "submitted" && r.status !== "signed")?.id
  const row = (r: ApiOfficialReturn): ReturnRow => {
    const when = dueOf(r)
    const date = dates.dayMonth(r.due_date)
    // The table has no branch column: the button's name says which branch's return it is.
    const where = r.branch ? b(r.branch.name) : tl("allBranches")
    const label = tl(`title.${r.authority}`, { period: tl("labelPeriod", { period: period(r.period), year: periodYear(r.period.code), where }) })
    return {
      id: r.id,
      name: tl(`name.${r.authority}`),
      href: returnHref(String(r.id)),
      flow: r.id === moh ? "rp-ret-moh" : undefined,
      to: b(AUTHORITY[r.authority].name),
      period: period(r.period),
      due: { text: when === "date" ? date : t(when), urgent: when !== "date", soon: when !== "date" },
      dueLine: when === "date" ? t("dueLine", { date }) : when === "today" ? tl("dueToday") : t("dueTomorrow"),
      status: status(r),
      action:
        r.status === "submitted" ? (
          <Button size="sm" variant="outline" onClick={() => void download(r.id)} loading={making === r.id} disabled={making !== null} aria-label={t("downloadLabel", { name: label })}>
            {t("download")}
          </Button>
        ) : r.can_sign ? (
          <UnavailableTip reason="thirdParty">
            <Button size="sm" disabled aria-label={t("submitLabel", { name: label })}>
              {t("submit")}
            </Button>
          </UnavailableTip>
        ) : (
          <Button size="sm" variant="outline" asChild>
            <Link href={returnHref(String(r.id))} aria-label={t("openLabel", { name: label })}>
              {t("open")}
            </Link>
          </Button>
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
      {got && got.rows.length > 0 && (
        <footer className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-xs text-muted-foreground tabular-nums">
            {moreFailed ? tl("moreFailed") : tl("showing", { shown: got.rows.length, total: Math.max(got.total, got.rows.length) })}
          </p>
          {rest && (
            <Button variant="outline" size="sm" onClick={showMore} loading={adding} disabled={adding}>
              {tl("showMore")}
            </Button>
          )}
        </footer>
      )}
      <span role="status" className="sr-only">
        {making !== null ? tl("preparing") : ""}
      </span>
    </ReturnsView>
  )
}
