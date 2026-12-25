"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { StatusTone } from "@/components/ds/status-badge"

/** Small pieces the sample reports and the reports on the API share. */

/** Compact row (tablet / mobile): title · sub line · end value. */
export function Item({ title, sub, end }: { title: React.ReactNode; sub: React.ReactNode; end: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{sub}</span>
      </div>
      <span className="shrink-0 text-sm font-medium tabular-nums">{end}</span>
    </div>
  )
}

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const

/** Weekday label: Sun, Mon … (Arabic design: single letters ح ن ث …). */
export function useWeekday() {
  const t = useTranslations("appointments")
  const locale = useLocale()
  const letters = t("calendar.weekdays").split(",")
  return (i: number) => (locale === "ar" ? letters[i] : t(`reports.weekday.${WEEKDAYS[i]}`))
}

export const Grid2 = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 md:gap-6 xl:grid-cols-2">{children}</div>

export const utilTone = (p: number): StatusTone => (p > 90 ? "warning" : p < 70 ? "destructive" : "success")
export const UTIL_BAR: Record<string, string> = { warning: "bg-warning", destructive: "bg-destructive", success: "bg-chart-1" }

const HEAT_BG = ["bg-blue-100", "bg-blue-200", "bg-blue-300", "bg-blue-400", "bg-blue-500", "bg-blue-600"]
const HEAT_HOURS = ["08", "09", "10", "11", "12", "13", "14", "15"]

/** Busy hours (design: Sun–Thu × 08–15, blue 100 → 600) with a Quiet → Busy legend. `levels` are 1 to 6. */
export function Heatmap({ levels }: { levels: readonly (readonly number[])[] }) {
  const t = useTranslations("appointments.reports")
  const wday = useWeekday()
  return (
    <div className="flex flex-col gap-2 overflow-x-auto">
      <div role="grid" aria-label={t("utilisation.busy")} className="grid min-w-90 grid-cols-[2.5rem_repeat(8,minmax(0,1fr))] gap-1 text-xs">
        <span />
        {HEAT_HOURS.map((h) => (
          <span key={h} className="text-center text-muted-foreground tabular-nums">
            {h}
          </span>
        ))}
        {WEEKDAYS.slice(0, 5).map((d, r) => (
          <React.Fragment key={d}>
            <span className="self-center text-muted-foreground">{wday(r)}</span>
            {levels[r].map((lv, c) => (
              <span
                key={c}
                role="gridcell"
                aria-label={t("utilisation.cell", { day: t(`weekday.${d}`), hour: HEAT_HOURS[c], n: lv })}
                className={`h-7 rounded-md ${HEAT_BG[lv - 1]}`}
              />
            ))}
          </React.Fragment>
        ))}
      </div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-hidden>
        {t("utilisation.quiet")}
        {HEAT_BG.map((c) => (
          <span key={c} className={`h-2 w-4 rounded-sm ${c}`} />
        ))}
        {t("utilisation.busyLabel")}
      </div>
    </div>
  )
}

export function CompletionBar({ pct }: { pct: number }) {
  return (
    <span className="flex items-center gap-3">
      <span className="h-1.5 w-22.5 overflow-hidden rounded-full bg-muted">
        <span className={`block h-full rounded-full ${pct >= 90 ? "bg-success" : "bg-warning"}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs tabular-nums">{pct}%</span>
    </span>
  )
}
