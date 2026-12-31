"use client"

import * as React from "react"
import { useTranslations } from "next-intl"
import type { DateRange } from "react-day-picker"

import type { ApiHomecareCancelReason, ApiHomecareHistoryRow } from "@/lib/api"
import { cn } from "@/lib/utils"
import { bareMrn } from "@/lib/mrn"
import { DateRangePicker } from "@/components/ds/pickers"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HomeCareLiveFrame } from "./live-frame"
import { dayOf, fieldDay, hhmm, isoDay, useHcLive, windowOf } from "./live-text"
import { HcCard, Latin, VisitBadge, ltrRun } from "./parts"
import { useHistory } from "./use-history"

const ALL = "all"
const DEFAULT_DAYS = 30
const MAX_DAYS = 366
const REASON = { patient: "patient", not_home: "notHome", hospital: "hospital", no_unit: "noUnit", mistake: "mistake", other: "other" } as const satisfies Record<ApiHomecareCancelReason, string>

/** The last 30 days, today included, on the clinic's clock. */
function lastDays(): { from: Date; to: Date } {
  const to = fieldDay(dayOf(new Date()))
  return { from: new Date(to.getFullYear(), to.getMonth(), to.getDate() - DEFAULT_DAYS + 1), to }
}

/**
 * Home care · Visit history on the API: the done, not-home and cancelled visits of the session branch, newest first, 25 at a time. The number and the
 * share on time come from the server for the same filter. No tracking link is sent yet, so that column shows a dash.
 */
export function HistoryLive() {
  const { t, tl } = useHcLive()
  const tc = useTranslations("common.actions")
  const errorId = React.useId()
  const [unit, setUnit] = React.useState(ALL)
  const [usual] = React.useState(lastDays)
  const [range, setRange] = React.useState<DateRange | undefined>()
  const from = range?.from ?? range?.to
  const to = range?.to ?? range?.from
  const tooLong = !!from && !!to && Math.round((+to - +from) / 86_400_000) >= MAX_DAYS
  const { rows, counts, hasMore, phase, more, showMore, reload } = useHistory(unit === ALL ? null : Number(unit), from ? isoDay(from) : null, to ? isoDay(to) : null, tooLong)
  const share = counts?.on_time_percent

  return (
    <HomeCareLiveFrame>
      <HcCard
        title={t("history.title")}
        text={phase === "ready" && counts ? (share == null ? t("history.textNoDone", { n: counts.total }) : t("history.text", { n: counts.total, pct: share })) : undefined}
        className="@container/hs"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <Select value={unit} onValueChange={setUnit}>
            <SelectTrigger aria-label={t("history.unit")} className="w-full sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("history.allUnits")}</SelectItem>
              {(counts?.units ?? []).map((u) => (
                <SelectItem key={u.id} value={String(u.id)}>
                  <Latin>{u.number}</Latin>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex w-full flex-col gap-1.5 sm:w-72">
            <DateRangePicker
              value={range ?? usual}
              onChange={setRange}
              placeholder={t("history.dates")}
              daysLabel={(n) => t("history.days", { n })}
              className="w-full"
              aria-label={t("history.dates")}
              aria-invalid={tooLong || undefined}
              aria-describedby={tooLong ? errorId : undefined}
            />
            {tooLong && (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {t("history.rangeMax")}
              </p>
            )}
          </div>
        </div>
        {phase === "error" ? (
          <EmptyState
            icon="danger"
            title={tl("loadFailed")}
            description={tl("loadFailedText")}
            className="py-8"
            actions={
              <Button variant="outline" size="sm" onClick={reload}>
                {tc("tryAgain")}
              </Button>
            }
          />
        ) : phase === "loading" ? (
          <div role="status" aria-label={tl("loading")}>
            {Array.from({ length: 8 }, (_, i) => (
              <SkeletonRow key={i} />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState icon="clipboard-text" title={t("history.none")} className="py-8" />
        ) : (
          <>
            <Rows rows={rows} />
            {hasMore && counts && !tooLong && (
              <div className="flex flex-col items-center gap-2">
                <p className="text-xs text-muted-foreground tabular-nums">{tl("showing", { shown: rows.length, total: counts.total })}</p>
                {more === "failed" && <p className="text-xs text-destructive">{tl("loadFailed")}</p>}
                <Button variant="outline" size="sm" onClick={showMore} loading={more === "loading"}>
                  {tl("showMore")}
                </Button>
              </div>
            )}
          </>
        )}
      </HcCard>
    </HomeCareLiveFrame>
  )
}

function Rows({ rows }: { rows: ApiHomecareHistoryRow[] }) {
  const { t, name, d } = useHcLive()
  const service = (v: ApiHomecareHistoryRow) => name({ name_en: v.service_en, name_ar: v.service_ar })
  const arrived = (v: ApiHomecareHistoryRow) => {
    if (v.status !== "done")
      return (
        <span className="flex flex-col items-start gap-0.5">
          {v.status === "not_home" ? <StatusBadge tone="neutral">{t("history.notHome")}</StatusBadge> : <VisitBadge status="cancelled" />}
          {v.status === "cancelled" && v.cancel_reason && <span className="text-xs text-muted-foreground">{t(`requests.reasons.${REASON[v.cancel_reason]}`)}</span>}
        </span>
      )
    if (v.late_minutes === null) return "—"
    return (
      <span className="flex flex-col items-start gap-0.5">
        {v.late_minutes > 0 ? <StatusBadge tone="warning">{t("history.late", { n: v.late_minutes })}</StatusBadge> : <StatusBadge tone="success">{t("history.onTime")}</StatusBadge>}
        {v.arrived_at && <Latin className="text-xs text-muted-foreground">{hhmm(v.arrived_at)}</Latin>}
      </span>
    )
  }
  const duration = (v: ApiHomecareHistoryRow) => (v.minutes_on_site === null ? "—" : t("min", { n: v.minutes_on_site }))
  const opened = (v: ApiHomecareHistoryRow) => (v.link_opened === null ? "—" : t(v.link_opened ? "history.yes" : "history.no"))
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  return (
    <>
      <div className="hidden overflow-hidden rounded-lg border @3xl/hs:block">
        <table className="w-full table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[15%]" />
            <col className="w-[17%]" />
            <col className="w-[17%]" />
            <col className="w-[10%]" />
            <col />
            <col className="w-[10%]" />
            <col className="w-[11%]" />
          </colgroup>
          <thead className="bg-muted">
            <tr>
              {(["date", "patient", "service", "ambulance", "arrived", "duration", "opened"] as const).map((k) => (
                <th key={k} className={th}>
                  {t(`history.col.${k}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.number} className="border-t">
                <td className={td}>
                  <span className="flex flex-col">
                    <span>{d.dayMonth(v.date)}</span>
                    <Latin className="text-xs text-muted-foreground">{windowOf(v)}</Latin>
                  </span>
                </td>
                <td className={td}>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{name(v.patient)}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      <bdi>{t("mrn", { no: ltrRun(bareMrn(v.patient.mrn)) })}</bdi>
                    </span>
                  </span>
                </td>
                <td className={cn(td, "truncate")}>{service(v)}</td>
                <td className={cn(td, "truncate")}>{v.unit ? <Latin>{v.unit}</Latin> : name(v.person)}</td>
                <td className={td}>{arrived(v)}</td>
                <td className={cn(td, "tabular-nums")}>{duration(v)}</td>
                <td className={td}>{opened(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="flex flex-col rounded-lg border @3xl/hs:hidden">
        {rows.map((v) => (
          <li key={v.number} className="flex flex-col gap-1.5 border-b p-3 last:border-b-0">
            <span className="flex items-start gap-2">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">{name(v.patient)}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  <bdi>{[t("mrn", { no: ltrRun(bareMrn(v.patient.mrn)) }), d.dayMonth(v.date), ltrRun(windowOf(v)), service(v), v.unit ? ltrRun(v.unit) : v.person && name(v.person)].filter(Boolean).join(" · ")}</bdi>
                </span>
              </span>
              {arrived(v)}
            </span>
            <span className="text-xs text-muted-foreground">
              <bdi>{`${t("history.col.duration")}: ${duration(v)} · ${t("history.col.opened")}: ${opened(v)}`}</bdi>
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
