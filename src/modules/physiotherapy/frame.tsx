"use client"

import * as React from "react"

import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { THERAPISTS } from "./data"
import { dayCounts, planStatus } from "./machine"
import { usePlans, useSessions } from "./store"
import { OTHER_PLANS } from "./data"

/**
 * Physiotherapy module frame (every module tab): tabs Today · 18, Therapists · 6, Plans of care · 46, Exercises,
 * Food plans, Reports, with the counts of the sample day in the sample build and those of the page on a real session, and the tab's actions at the end of the row. Mobile: the tabs (scrolling), then the actions.
 * On the API the Reports tab, here and in the menu, shows only to who holds physiotherapy.stats.view (TAB_PERMISSIONS).
 */
export function PhysioFrame({ counts, actions, children }: { /** The tab counts of a real session. */ counts?: Record<string, number>; actions?: React.ReactNode; children?: React.ReactNode }) {
  const sample = useAuthMode() !== "api"
  const c = dayCounts(useSessions())
  const plans = usePlans().filter((p) => !["completed", "discharged"].includes(planStatus(p)))
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="physiotherapy" counts={sample ? { today: c.all, therapists: THERAPISTS.length, plans: plans.length + OTHER_PLANS.active } : (counts ?? {})} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
