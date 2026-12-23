"use client"

import * as React from "react"
import type { DateRange } from "react-day-picker"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { DateRangePicker } from "@/components/ds/pickers"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AMBULANCES } from "./data"
import { HomeCareFrame } from "./frame"
import { HcCard, Latin, VisitBadge, ltrRun } from "./parts"
import { usePastVisits } from "./store"
import { useHc } from "./text"
import type { Visit } from "./types"

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/**
 * Home care · History (tab not drawn; the Requests table pattern): completed and cancelled visits — date (Hijri by
 * default), patient, service, ambulance, arrived (on time / late by N min), time on site, tracking link opened — filtered
 * by ambulance and dates. Export (v17.1 gap fill) downloads the rows shown as Excel.
 */
export function HomeCareHistory() {
  return (
    <HomeCareFrame>
      <Body />
    </HomeCareFrame>
  )
}

function Body() {
  const { t, b, ar, name, win } = useHc()
  const dates = useDates()
  const all = usePastVisits()
  const [unit, setUnit] = React.useState("all")
  const [range, setRange] = React.useState<DateRange | undefined>()
  const list = all
    .filter((v) => (unit === "all" ? true : v.ambulanceId === unit))
    .filter((v) => !range?.from || (v.date >= iso(range.from) && v.date <= iso(range.to ?? range.from)))
    .sort((a, c) => c.date.localeCompare(a.date) || (c.window.from - a.window.from))
  const arrived = (v: Visit) => {
    if (v.status === "cancelled")
      return (
        <span className="flex flex-col items-start gap-0.5">
          <VisitBadge status="cancelled" />
          {v.cancelReason && <span className="text-xs text-muted-foreground">{b(v.cancelReason)}</span>}
        </span>
      )
    if (v.arrivedAt === undefined) return "—"
    const late = v.arrivedAt - v.window.to
    return late > 0 ? <StatusBadge tone="warning">{t("history.late", { n: late })}</StatusBadge> : <StatusBadge tone="success">{t("history.onTime")}</StatusBadge>
  }
  const dur = (v: Visit) => (v.arrivedAt !== undefined && v.doneAt !== undefined ? t("min", { n: v.doneAt - v.arrivedAt }) : "—")
  const opened = (v: Visit) => (v.status === "cancelled" || !v.token ? "—" : v.opened ? t("history.yes") : t("history.no"))
  const th = "h-10 px-2 text-start text-xs font-medium text-muted-foreground first:ps-4 last:pe-4"
  const td = "px-2 py-2.5 align-middle first:ps-4 last:pe-4"
  const exportList = () => {
    const file = `home-care-history-${stamp()}.xlsx`
    const head = (["date", "patient", "service", "ambulance", "arrived", "duration", "opened"] as const).map((k) => t(`history.col.${k}`))
    const rows = list.map((v) => [
      `${dates.dayMonth(v.date)} · ${win(v.window)}`,
      name(v),
      b(v.service),
      v.ambulanceId ?? "—",
      v.status === "cancelled" ? [t("visitStatus.cancelled"), ...(v.cancelReason ? [b(v.cancelReason)] : [])].join(" · ") : v.arrivedAt === undefined ? "—" : v.arrivedAt > v.window.to ? t("history.late", { n: v.arrivedAt - v.window.to }) : t("history.onTime"),
      dur(v),
      opened(v),
    ])
    saveBlob(xlsxBlob(head, rows, { sheet: t("history.title"), rtl: ar }), file)
    toast.success(t("history.exported"), { description: t("history.exportedText", { n: list.length, file }) })
  }
  const done = list.filter((v) => v.status === "done")
  const onTime = done.filter((v) => (v.arrivedAt ?? 0) <= v.window.to).length
  return (
    <HcCard
      title={t("history.title")}
      text={t("history.text", { n: list.length, pct: done.length ? Math.round((onTime / done.length) * 100) : 0 })}
      className="@container/hs"
      flow="hc-history"
      action={
        <Button variant="outline" onClick={exportList} disabled={!list.length} data-flow="hc-h-export">
          <Icon name="export" size={20} />
          {t("history.export")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Select value={unit} onValueChange={setUnit}>
          <SelectTrigger aria-label={t("history.unit")} data-flow="hc-h-unit" className="w-full sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("history.allUnits")}</SelectItem>
            {AMBULANCES.map((u) => (
              <SelectItem key={u.id} value={u.id}>
                <Latin>{u.id}</Latin>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div data-flow="hc-h-dates" className="w-full sm:w-72">
          <DateRangePicker value={range} onChange={setRange} placeholder={t("history.dates")} daysLabel={(n) => t("history.days", { n })} className="w-full" aria-label={t("history.dates")} />
        </div>
      </div>
      {list.length === 0 ? (
        <EmptyState icon="clipboard-text" title={t("history.none")} className="py-8" />
      ) : (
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
                {list.map((v) => (
                  <tr key={v.id} className="border-t">
                    <td className={td}>
                      <span className="flex flex-col">
                        <span>{dates.dayMonth(v.date)}</span>
                        <Latin className="text-xs text-muted-foreground">{win(v.window)}</Latin>
                      </span>
                    </td>
                    <td className={cn(td, "truncate")}>{name(v)}</td>
                    <td className={cn(td, "truncate")}>{b(v.service)}</td>
                    <td className={td}>{v.ambulanceId ? <Latin>{v.ambulanceId}</Latin> : "—"}</td>
                    <td className={td}>{arrived(v)}</td>
                    <td className={cn(td, "tabular-nums")}>{dur(v)}</td>
                    <td className={td}>{opened(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col rounded-lg border @3xl/hs:hidden">
            {list.map((v) => (
              <li key={v.id} className="flex flex-col gap-1.5 border-b p-3 last:border-b-0">
                <span className="flex items-start gap-2">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{name(v)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      <bdi>{[dates.dayMonth(v.date), ltrRun(win(v.window)), b(v.service), ...(v.ambulanceId ? [ltrRun(v.ambulanceId)] : [])].join(" · ")}</bdi>
                    </span>
                  </span>
                  {arrived(v)}
                </span>
                <span className="text-xs text-muted-foreground">
                  <bdi>{`${t("history.col.duration")}: ${dur(v)} · ${t("history.col.opened")}: ${opened(v)}`}</bdi>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </HcCard>
  )
}
