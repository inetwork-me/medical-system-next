"use client"

import * as React from "react"

import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { MODULES, TAB_PERMISSIONS } from "@/config/modules"
import { useHolds } from "@/modules/labs/worklist-source"
import { dayCounts } from "./machine"
import { useImagingOrders } from "./store"

const WITHOUT_REPORTS = MODULES.find((m) => m.id === "imaging")?.tabs?.map((t) => t.key).filter((k) => k !== "reports")

/**
 * Imaging module frame (every module tab): tabs Worklist · 64, Scanners · 12, Reading · 9, Exam catalog, Reports,
 * with the counts of the sample day in the sample build and the page's own `counts` on the API, and the tab's actions at the end of the row. Mobile: the tabs (scrolling), then the actions as full-width buttons.
 * On the API the Reports tab shows only to who holds imaging.stats.view.
 */
export function ImagingFrame({ counts, actions, children }: { counts?: Record<string, number>; actions?: React.ReactNode; children?: React.ReactNode }) {
  const sample = useAuthMode() !== "api"
  const reports = useHolds(TAB_PERMISSIONS["imaging.reports"])
  const c = dayCounts(useImagingOrders())
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="imaging" only={sample || reports ? undefined : WITHOUT_REPORTS} counts={sample ? { worklist: c.all, scanners: c.toScan, reading: c.toSign } : (counts ?? {})} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
