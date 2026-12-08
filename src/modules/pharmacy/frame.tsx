"use client"

import { useTranslations } from "next-intl"
import * as React from "react"

import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"

/**
 * Pharmacy module frame (every module tab, v16.0): the module tabs row with the tab's actions at the end. Mobile: the tabs
 * (scrolling), then the actions. Pass `counts` keyed by tab key to show a count pill on a tab.
 */
export function PharmacyFrame({ actions, counts, children }: { actions?: React.ReactNode; counts?: Partial<Record<string, number>>; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="pharmacy" counts={counts} />} actions={actions} />
      {children}
    </PageContainer>
  )
}

/** Stand-in for a screen that isn't built yet (shared plumbing step). */
export function PharmacyPlaceholder() {
  const t = useTranslations("pharmacy")
  return <EmptyState icon="pill" title={t("title")} description={t("placeholder")} />
}
