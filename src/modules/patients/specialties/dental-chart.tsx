"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { useIsMobile } from "@/hooks/use-media-query"
import { useAuthMode } from "@/components/shell/session"
import { usePatientId } from "@/modules/patients/href"
import { useText } from "../profile/use-patient"
import { DentalActions } from "./dental-actions"
import { DentalChartLayout, HistorySheet, NoDentalChart } from "./dental-chart-layout"
import { LiveDentalChart } from "./dental-chart-live"
import { startDentalChart, useDentalRecord, useSelectedTooth } from "./dental-store"
import { ToothPanel } from "./tooth-panel"
import { Workspace } from "./workspace"

/** Patients · Dental chart: the API on the real session, the sample file in the sample build. */
export function DentalChartWorkspace() {
  return useAuthMode() === "api" ? <LiveDentalChart /> : <SampleDentalChart />
}

function SampleDentalChart() {
  const sp = useSearchParams()
  const toothParam = Number(sp.get("tooth"))
  const initialTooth = Number.isFinite(toothParam) && toothParam > 0 ? toothParam : undefined
  const id = usePatientId()
  const { b } = useText()
  const rec = useDentalRecord(id)
  const [selected, setSelected] = useSelectedTooth(id, initialTooth)
  const [history, setHistory] = React.useState(false)
  const mobile = useIsMobile()
  // A patient's first dental visit: opening the chart on a tablet / computer starts a blank chart.
  React.useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) startDentalChart(id)
  }, [id])

  return (
    <Workspace kind="dental" mode="chart" actions={rec && <DentalActions />}>
      {!rec ? (
        <NoDentalChart />
      ) : (
        <DentalChartLayout
          rec={rec}
          selected={selected}
          onSelect={setSelected}
          readOnly={mobile}
          onHistory={() => setHistory(true)}
          panel={(className) => <ToothPanel id={id} rec={rec} fdi={selected} onClose={() => setSelected(null)} readOnly={mobile} className={className} />}
        />
      )}
      {rec && (
        <HistorySheet
          open={history}
          onOpenChange={setHistory}
          visits={rec.history.length}
          since={rec.history.at(-1)?.date ?? null}
          rows={rec.history.map((v) => ({ key: v.date + v.title.en, date: v.date, title: b(v.title), by: b(v.doctor) }))}
        />
      )}
    </Workspace>
  )
}
