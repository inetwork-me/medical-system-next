"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { useDates } from "@/i18n/dates"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { PCard } from "../profile/side"
import type { DentalChartRecord, Dentition } from "./data"
import { PlanTable } from "./plan"
import { DentalChartView, DentalLegend, type Layer } from "./tooth"

/**
 * Patients · Dental chart (1440 / 768), for any source of the chart. Desktop: toolbar (layers · dentition · History), full chart +
 * legend, wide treatment plan, Tooth Panel on the side. Tablet: mode tabs, layers, tablet-size chart, Tooth Panel below. Phones:
 * view-only. One selection drives the chart, the plan rows and the panel.
 */
export function DentalChartLayout({
  rec,
  selected,
  onSelect,
  readOnly,
  onHistory,
  panel,
}: {
  rec: DentalChartRecord
  selected: number | null
  onSelect: (fdi: number | null) => void
  /** No "Add treatment": a phone, or a role that may only read the chart. */
  readOnly: boolean
  onHistory: () => void
  panel: (className: string) => React.ReactNode
}) {
  const t = useTranslations("specialties.chartWs")
  const [layer, setLayer] = React.useState<Layer>("all")
  const [dentition, setDentition] = React.useState<Dentition>("permanent")
  const mobile = useIsMobile()

  const addTreatment = () => {
    if (selected == null) {
      toast.info(t("pickTooth"), { description: t("pickToothText") })
      return
    }
    const el = document.getElementById(`treatment-${selected}`)
    el?.scrollIntoView({ block: "center", behavior: "smooth" })
    el?.focus()
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="flex min-w-0 flex-col gap-4" data-print-area>
        {mobile && (
          <p className="flex items-center gap-2 rounded-[10px] bg-info-soft px-3 py-2 text-xs text-info-soft-foreground">
            <Icon name="info-circle" size={16} className="shrink-0" />
            {t("viewOnly")}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Seg
            label={t("layers.label")}
            value={layer}
            onChange={setLayer}
            options={(["all", "existing", "planned", "done"] as const).map((k) => ({ value: k, label: t(`layers.${k}`) }))}
            className="max-xl:w-full max-xl:*:flex-1"
          />
          <Seg
            label={t("dentition.label")}
            value={dentition}
            onChange={setDentition}
            options={(["permanent", "mixed", "baby"] as const).map((k) => ({ value: k, label: t(`dentition.${k}`) }))}
            className="max-xl:hidden"
          />
          <Button variant="outline" onClick={onHistory} className="ms-auto max-xl:hidden">
            <Icon name="clock" size={20} />
            {t("history")}
          </Button>
        </div>
        <PCard
          title={t("chartTitle")}
          description={
            <bdi>
              <span className="max-xl:hidden">{t("chartHint")}</span>
              <span className="xl:hidden">{t("chartHintShort", { dentition: t(`dentition.${dentition}Teeth`) })}</span>
            </bdi>
          }
          className="max-md:p-4 md:p-4 xl:p-6"
        >
          <ChartSizes chart={rec.chart} selected={selected} onSelect={onSelect} dentition={dentition} layer={layer} />
          <DentalLegend />
        </PCard>
        <PlanTable rec={rec} selected={selected} onSelect={onSelect} onAdd={readOnly ? undefined : addTreatment} className="max-xl:hidden" />
      </div>
      {panel("xl:sticky xl:top-20 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto")}
    </div>
  )
}

/** The patient has no dental chart, and nobody can start one here. */
export function NoDentalChart() {
  const t = useTranslations("specialties.chartWs")
  return (
    <div className="rounded-xl border bg-card">
      <EmptyState icon="health" title={t("emptyTitle")} description={t("emptyText")} className="py-16" />
    </div>
  )
}

/** Full chart on wide cards, the tablet size from 41.5rem, four compact rows on phones (by the card's own width). */
function ChartSizes(props: Omit<React.ComponentProps<typeof DentalChartView>, "size" | "className">) {
  return (
    <>
      <DentalChartView {...props} size="full" className="hidden @min-[54rem]/widget:flex" />
      <DentalChartView {...props} size="tablet" className="hidden @min-[41.5rem]/widget:flex @min-[54rem]/widget:hidden" />
      <DentalChartView {...props} size="compact" className="@min-[41.5rem]/widget:hidden" />
    </>
  )
}

function Seg<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex gap-0.5 rounded-lg bg-muted p-[3px]", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className="h-8 rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-card aria-checked:text-foreground aria-checked:shadow-xs"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export type HistoryRow = { key: string; date: string; title: string; by: string; status?: "existing" | "planned" | "done" }

/** Chart history (toolbar "History"): the dental visits that changed the chart. */
export function HistorySheet({
  open,
  onOpenChange,
  visits,
  since,
  rows,
  state = "ready",
  onRetry,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  visits: number
  since: string | null
  rows: HistoryRow[]
  state?: "loading" | "error" | "ready"
  onRetry?: () => void
}) {
  const t = useTranslations("specialties.dental.history")
  const ts = useTranslations("specialties.tooth.status")
  const tw = useTranslations("specialties.chartWs")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const dates = useDates()
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{t("title")}</SheetTitle>
          <SheetDescription>{state === "ready" && (visits && since ? t("description", { count: visits, since: dates.monthYear(since) }) : t("none"))}</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {state === "loading" && (
            <div className="flex flex-col gap-3" role="status" aria-busy="true">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          )}
          {state === "error" && (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">{tw("historyFailed")}</p>
              <Button variant="outline" size="sm" onClick={onRetry}>
                {tryAgain}
              </Button>
            </div>
          )}
          {state === "ready" && (
            <ul>
              {rows.map((v) => (
                <li key={v.key} className="flex items-center gap-3 border-b py-3 last:border-0">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-medium">{v.title}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {dates.short(v.date)} · {v.by}
                    </span>
                  </div>
                  {v.status && v.status !== "done" ? (
                    <StatusBadge tone={v.status === "planned" ? "warning" : "neutral"}>{ts(v.status)}</StatusBadge>
                  ) : (
                    <StatusBadge tone="success">{t("done")}</StatusBadge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  )
}
