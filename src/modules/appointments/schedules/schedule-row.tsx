"use client"

import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { StatusBadge } from "@/components/ds/status-badge"

export type RowCell = {
  /** The day, yyyy-mm-dd. */
  day: string
  /** hours: the doctor works (text is the hours); off: time off covers the day; none: not a working day. */
  state: "hours" | "off" | "none"
  text?: string
}

export type RowLeave = { id: string | number; range: string; pending?: boolean }

/**
 * One doctor of Appointments · Doctor schedules (1440 / 768 / 390): who (avatar · name · clinic · slot length), the week Sun–Sat
 * (hours / Off / —), today's load bar (amber from 85%) and an "On leave" badge for each time off that has not ended. Wide: one line;
 * tablet / mobile: stacked. Shared by the sample page and the page on the API.
 */
export function ScheduleRowView({ initials, name, sub, cells, load, leaves }: { initials: string; name: string; sub: string; cells: RowCell[]; load: [number, number]; leaves: RowLeave[] }) {
  const t = useTranslations("appointments.schedules")
  const tc = useTranslations("appointments.calendar")
  const locale = useLocale()
  const dates = useDates()
  const [used, total] = load
  const pct = total > 0 ? Math.round((used / total) * 100) : 0
  // Arabic design uses single-letter weekdays (ح ن ث …); English uses Sun, Mon …
  const letters = tc("weekdays").split(",")
  const dayName = (day: string, i: number) => (locale === "ar" ? letters[i] : dates.weekdayShort(day))

  return (
    <li className="flex flex-col gap-3 border-b py-5 first:pt-1 last:border-b-0 last:pb-1 @min-[60rem]/sched:flex-row @min-[60rem]/sched:items-center @min-[60rem]/sched:gap-4 @min-[60rem]/sched:py-3.5">
      <div className="flex items-center gap-2.5 @min-[60rem]/sched:w-60 @min-[60rem]/sched:shrink-0">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">{initials}</span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">{sub}</span>
        </span>
      </div>
      <ol className="grid min-w-0 grid-cols-7 gap-1 @min-[60rem]/sched:flex-1">
        {cells.map((c, i) => {
          const working = c.state !== "none"
          const label = c.state === "none" ? t("notWorking") : c.state === "off" ? t("off") : (c.text ?? "")
          return (
            <li
              key={i}
              aria-label={`${dates.full(c.day)}: ${label}`}
              className={cn("flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-0.5 py-1.5 text-xs whitespace-nowrap", working ? "bg-accent" : "bg-muted")}
            >
              <span className="text-muted-foreground">{dayName(c.day, i)}</span>
              <span className={cn("font-medium tabular-nums", working ? "text-accent-foreground" : "text-muted-foreground")}>
                {c.state === "none" ? "—" : c.state === "off" ? t("off") : <bdi dir="ltr">{c.text}</bdi>}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="flex flex-col gap-2 @min-[60rem]/sched:w-42.5 @min-[60rem]/sched:shrink-0">
        <div className="flex flex-col gap-1" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={used} aria-label={t("load", { used, total })}>
          <span className="flex items-center gap-1.5 text-xs">
            <span className="flex-1 text-muted-foreground">{t("today")}</span>
            <span className="font-medium tabular-nums">
              {used}/{total}
            </span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-muted">
            <span className={cn("block h-full rounded-full", pct >= 85 ? "bg-warning" : "bg-primary")} style={{ width: `${pct}%` }} />
          </span>
        </div>
        {leaves.map((o) => (
          <StatusBadge key={o.id} tone="warning">
            {t(o.pending ? "onLeavePending" : "onLeave", { range: o.range })}
          </StatusBadge>
        ))}
      </div>
    </li>
  )
}
