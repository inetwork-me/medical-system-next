"use client"

import * as React from "react"

import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useAuthMode } from "@/components/shell/session"
import { useClinicsSummary } from "./list/source"
import { useClinics } from "./store"

/**
 * Clinics module frame (every module tab): tabs Clinics · n, Services & prices, Rooms, Reports, with the tab's actions
 * at the end of the row (Header v2). Mobile: the tabs, then the actions as equal full-width buttons.
 */
export function ClinicsFrame({ actions, children }: { actions?: React.ReactNode; children?: React.ReactNode }) {
  const live = useAuthMode() === "api"
  const mock = useClinics().length
  // On the real session the count is the API's (one request, shared with the page); none shows until it lands.
  const { data } = useClinicsSummary()
  const count = live ? data?.clinics : mock
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="clinics" counts={count === undefined ? undefined : { list: count }} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
