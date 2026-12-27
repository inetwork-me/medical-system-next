"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { usePatientId } from "@/modules/patients/href"
import { isPatientId } from "../profile/file-source"
import { DentalActionButtons } from "./dental-actions"
import { DentalChartLayout, HistorySheet, NoDentalChart } from "./dental-chart-layout"
import { useDentalEditor } from "./dental-editor"
import { useDentalHistory, useHistoryRows } from "./dental-source"
import { WorkspaceMessage, WorkspaceNotFound, WorkspaceShell } from "./workspace"

/**
 * Patients · Dental chart on the real session (PWS-01). The first "Update plan" starts a patient's chart; until then an editor sees
 * a blank one and everyone else the empty state. Phones and roles without `patients.dental.edit` only read.
 */
export function LiveDentalChart() {
  const ts = useTranslations("shell")
  const dental = useTranslations("patients.page.tabs")("dental")
  const id = usePatientId()
  if (!isTabEnabled("patients", "dental"))
    return <WorkspaceMessage icon="health" title={ts("unavailable.title", { module: dental })} description={ts("unavailable.tabText", { module: ts("nav.patients") })} />
  if (!holdsPermission("records.record.view")) return <WorkspaceMessage icon="lock" title={ts("noAccess.title", { module: dental })} description={ts("noAccess.text")} />
  if (!isPatientId(id)) return <WorkspaceNotFound />
  return <Chart key={id} id={id} />
}

function Chart({ id }: { id: string }) {
  const { ready, message } = useDentalEditor(id, "chart")
  const history = useDentalHistory(id)
  const toRows = useHistoryRows()
  const [historyOpen, setHistoryOpen] = React.useState(false)
  if (!ready) return message

  const { chart, rec, readOnly } = ready
  const openHistory = () => {
    history.load()
    setHistoryOpen(true)
  }
  const empty = !chart.started && readOnly
  const rows = history.data && toRows(history.data.data)

  return (
    <WorkspaceShell kind="dental" mode="chart" live person={ready.person} actions={!empty && !ready.mobile && <DentalActionButtons onPrint={ready.print} onSave={ready.save} readOnly={readOnly} />}>
      {empty ? (
        <NoDentalChart />
      ) : (
        <DentalChartLayout rec={rec} selected={ready.selected} onSelect={ready.setSelected} readOnly={readOnly} onHistory={openHistory} panel={ready.panel} />
      )}
      <HistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        visits={history.data?.meta.visits ?? 0}
        since={history.data?.meta.since ?? null}
        rows={rows ?? []}
        state={history.state}
        onRetry={history.load}
      />
    </WorkspaceShell>
  )
}
