"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Icon } from "@/components/ds/icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useTabCounts } from "../calendar/data"
import { AppointmentsFrame } from "../frame"
import { ExportListDialog } from "../list/export-dialog"
import { REPORTS } from "./data"

/** Today's date in Riyadh as YYYY-MM-DD. */
function riyadhToday(): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

/**
 * Appointments · Reports on the API: the six fixed cards need no data. The module tab numbers are the only read. Export is the
 * server CSV of today's list (D33). "Open report" is switched off until the report pages exist (D49).
 */
export function LiveAppointmentsReportsIndex() {
  const t = useTranslations("appointments.reports")
  const tc = useTranslations("common")
  const tabs = useTabCounts(true)
  const [exporting, setExporting] = React.useState(false)
  const day = riyadhToday()
  return (
    <AppointmentsFrame onExport={() => setExporting(true)} counts={tabs ?? undefined}>
      <div className="grid gap-4 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
        {REPORTS.map((r) => (
          <article key={r.key} className="flex flex-col gap-3.5 rounded-xl border bg-card p-6">
            <div className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-primary">
                <Icon name={r.icon} size={22} />
              </span>
              <span className="flex-1" />
              <Badge variant="secondary">{t(`badge.${r.key}`)}</Badge>
            </div>
            <h2 className="text-lg font-semibold">{t(`cards.${r.key}.title`)}</h2>
            <p className="flex-1 text-sm text-muted-foreground">{t(`cards.${r.key}.desc`)}</p>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-xs text-muted-foreground">{t("metaLive")}</span>
              <Button variant="outline" size="sm" disabled title={tc("availability.notAvailable")}>
                {t("open")}
                <Icon name="arrow-right-1" size={16} />
              </Button>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{tc("availability.notAvailable")}</p>
          </article>
        ))}
      </div>
      {exporting && <ExportListDialog open={exporting} onOpenChange={setExporting} chip="all" count={tabs?.list ?? 0} day={day} />}
    </AppointmentsFrame>
  )
}
