"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"

export type ScheduleRow = {
  id: string
  name: string
  when: string
  /** "3 people · PDF". */
  to: string
  next: string
  status: "active" | "paused" | "failed"
  /** Why the last send failed; the table only. */
  reason?: string
  /** Saved last in this session: marked so people (and the guide) find it. */
  fresh: boolean
  /** Send now, Edit or Fix; `compact` is the list below the table width. */
  action: (compact: boolean) => React.ReactNode
}

function Status({ s, reason }: { s: ScheduleRow; reason?: boolean }) {
  const t = useTranslations("reports.schedules.status")
  const tone = s.status === "active" ? "success" : s.status === "failed" ? "destructive" : "neutral"
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusBadge tone={tone}>{t(s.status)}</StatusBadge>
      {reason && s.reason && <span className="text-xs text-muted-foreground">{s.reason}</span>}
    </span>
  )
}

/**
 * Widget / Rep Schedules, the card: "Scheduled reports · Sent by email as PDF or Excel · times are Riyadh time" over the table (compact: a
 * list). The sample list and the real one fill the same rows. `body` replaces the rows while they load or when they did not.
 */
export function SchedulesView({ rows, note, body, children }: { rows: ScheduleRow[]; note?: string; body?: React.ReactNode; children?: React.ReactNode }) {
  const t = useTranslations("reports.schedules")
  return (
    <section aria-labelledby="rep-sched" className="@container/sc flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/sc:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rep-sched" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </header>
      {body ?? (rows.length === 0 ? (
        <EmptyState icon="calendar-2" title={t("empty")} description={t("emptyText")} className="py-12" />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-lg border @4xl/sc:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[212px]" />
                <col className="w-[142px]" />
                <col className="w-[162px]" />
                <col className="w-[180px]" />
                <col className="w-[100px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["report", "when", "to", "next", "status"] as const).map((c) => (
                    <th key={c} className="h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4">
                      {t(`col.${c}`)}
                    </th>
                  ))}
                  <th className="h-10 pe-4">
                    <span className="sr-only">{t("col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} data-flow={s.fresh ? "rp-sch-new" : undefined} className={cn("border-t", s.fresh && "bg-accent/50")}>
                    <td className="truncate px-2 py-3 ps-4 text-foreground">{s.name}</td>
                    <td className="px-2 py-3 text-muted-foreground">
                      <bdi>{s.when}</bdi>
                    </td>
                    <td className="px-2 py-3 text-foreground">{s.to}</td>
                    <td className="px-2 py-3 text-foreground">{s.next}</td>
                    <td className="px-2 py-2">
                      <Status s={s} reason />
                    </td>
                    <td className="py-2 pe-4 text-end">{s.action(false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @4xl/sc:hidden">
            {rows.map((s) => (
              <li key={s.id} data-flow={s.fresh ? "rp-sch-new" : undefined} className={cn("flex items-start gap-3 border-b py-3 last:border-b-0", s.fresh && "bg-accent/50")}>
                <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon name="send-2" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm text-foreground">{s.name}</span>
                  <span className="text-xs text-muted-foreground">
                    <bdi>{s.when}</bdi> · {s.to}
                  </span>
                  <Status s={s} />
                </span>
                <span className="shrink-0">{s.action(true)}</span>
              </li>
            ))}
          </ul>
        </>
      ))}
      {children}
    </section>
  )
}
