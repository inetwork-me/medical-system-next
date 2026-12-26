"use client"

import * as React from "react"

import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { dayCounts } from "./machine"
import { useImagingOrders } from "./store"

/**
 * Imaging module frame (every module tab): tabs Worklist · 64, Scanners · 12, Reading · 9, Exam catalog, Reports,
 * with the counts of the sample day only in the sample build, and the tab's actions at the end of the row. Mobile: the tabs (scrolling), then the actions as full-width buttons.
 */
export function ImagingFrame({ actions, children }: { actions?: React.ReactNode; children?: React.ReactNode }) {
  const sample = useAuthMode() !== "api"
  const c = dayCounts(useImagingOrders())
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="imaging" counts={sample ? { worklist: c.all, scanners: c.toScan, reading: c.toSign } : {}} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
