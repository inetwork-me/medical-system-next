"use client"

import * as React from "react"

import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { MODULES, TAB_PERMISSIONS } from "@/config/modules"
import { dayCounts } from "./counts"
import { useLabOrders } from "./store"
import { useHolds } from "./worklist-source"

const WITHOUT_REPORTS = MODULES.find((m) => m.id === "lab")?.tabs?.map((t) => t.key).filter((k) => k !== "reports")

/**
 * Lab module frame (every module tab): tabs Worklist · 64, Samples · 12, Results · 9, Test catalog, Reports, with the
 * tab's actions at the end of the row. Mobile: the tabs (scrolling), then the actions as equal full-width buttons.
 * The tab counts are sample numbers: shown in `mock` mode only, none in `api` mode until those tabs run on the API (D49); the Worklist
 * page passes the real ones (from the server's summary). On the API the Reports tab shows only to who holds lab.reports.view.
 */
export function LabFrame({ actions, counts, children }: { actions?: React.ReactNode; counts?: Record<string, number>; children?: React.ReactNode }) {
  const c = dayCounts(useLabOrders())
  const sample = useSampleData()
  const reports = useHolds(TAB_PERMISSIONS["lab.reports"])
  const only = sample || reports ? undefined : WITHOUT_REPORTS
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="lab" only={only} counts={counts ?? (sample ? { worklist: c.all, samples: c.collect, results: c.validate } : undefined)} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
