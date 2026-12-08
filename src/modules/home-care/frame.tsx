"use client"

import { useTranslations } from "next-intl"
import * as React from "react"

import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"

/**
 * HomeCare module frame (every module tab, v16.0): the module tabs row with the tab's actions at the end. Mobile: the tabs
 * (scrolling), then the actions. Pass `counts` keyed by tab key to show a count pill on a tab.
 */
export function HomeCareFrame({ actions, counts, children }: { actions?: React.ReactNode; counts?: Partial<Record<string, number>>; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="homeCare" counts={counts} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/** Stand-in for a screen that isn't built yet (shared plumbing step). */
export function HomeCarePlaceholder() {
  const t = useTranslations("homeCare")
  return <EmptyState icon="ambulance" title={t("title")} description={t("placeholder")} />
}
