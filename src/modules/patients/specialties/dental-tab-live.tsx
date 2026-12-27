"use client"

import * as React from "react"
import { notFound } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, getDentalTab, type ApiDentalTab } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useFile } from "../profile/live"
import { toChartRecord, useHistoryRows } from "./dental-source"
import { clinicTime } from "./dental-store"
import { DentalCards, NoDentalRecord } from "./dental-tab"

/**
 * Patients > Patient file > Dental on the real session (PAT-09): GET /api/patients/{id}/dental?view=tab, one request for the whole tab.
 * Read only; the chart and the plan are changed in their own workspaces. The chart opens with the tooth that was worked on last.
 */
type Got = { key: string; status: "ready" | "forbidden" | "missing" | "error"; data?: ApiDentalTab; canEdit?: boolean }

function useDentalTab(id: string, on: boolean) {
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<Got | null>(null)
  const key = `${id}|${attempt}`

  React.useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    getDentalTab(id, ctl.signal).then(
      (res) => setGot({ key, status: "ready", data: res.data, canEdit: res.meta.can_edit }),
      (e) => {
        if (e instanceof DOMException && e.name === "AbortError") return
        const code = e instanceof ApiError ? e.status : 0
        setGot({ key, status: code === 403 ? "forbidden" : code === 404 ? "missing" : "error" })
      },
    )
    return () => ctl.abort()
  }, [id, key, on])

  const now = got?.key === key ? got : null
  return { status: now?.status ?? ("loading" as const), data: now?.data ?? null, canEdit: now?.canEdit ?? false, reload: () => setAttempt((n) => n + 1) }
}

export function LiveDentalTab() {
  const file = useFile()
  const t = useTranslations("specialties.chartWs")
  const tp = useTranslations("patients.page")
  const tryAgain = useTranslations("common.actions")("tryAgain")
  const toRows = useHistoryRows()
  const id = String(file.id)
  const shown = file.specialty_tabs.dental
  const dental = useDentalTab(id, shown)

  if (!shown || dental.status === "missing") notFound()
  if (dental.status === "loading")
    return (
      <div className="flex flex-col gap-4 md:gap-6" role="status" aria-busy="true">
        <div className="grid grid-cols-2 gap-3 @min-[45rem]/tab:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  const d = dental.data
  if (!d)
    return (
      <div role="alert" className="flex flex-col items-start gap-2 rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">{dental.status === "forbidden" ? tp("medical.noAccess") : t("loadFailedText")}</p>
        {dental.status !== "forbidden" && (
          <Button variant="outline" size="sm" onClick={dental.reload}>
            {tryAgain}
          </Button>
        )}
      </div>
    )
  if (!d.started) return <NoDentalRecord id={id} canStart={dental.canEdit} />

  const rec = toChartRecord(d)
  const tooth = d.history.rows[0]?.fdi
  return (
    <DentalCards
      id={id}
      rec={{ ...rec, chart: { ...rec.chart, selected: tooth ?? 0 } }}
      preApproval={d.pre_approval && { ...d.pre_approval, steps: d.pre_approval.steps.map((s) => ({ key: s.key, ...(s.at ? { at: clinicTime(new Date(s.at)) } : {}) })) }}
      tooth={tooth}
      history={{ rows: toRows(d.history.rows), visits: d.history.visits, since: d.history.since }}
      canAdd={dental.canEdit}
      live
    />
  )
}
