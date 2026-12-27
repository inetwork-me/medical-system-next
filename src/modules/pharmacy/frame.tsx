"use client"

import { useTranslations } from "next-intl"
import * as React from "react"

import { EmptyState } from "@/components/ds/states"
import { usePageTitle } from "@/components/shell/page-title"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { isTabEnabled } from "@/lib/modules"
import { PHARMACY_HREF, PRODUCTS_HREF } from "./href"

export type PharmacyTab = "counter" | "products" | "batches" | "pnl" | "suppliers"

/**
 * Pharmacy module frame (every module tab, v16.0): the module tabs row with the tab's actions at the end. Mobile: the tabs
 * (scrolling), then the actions. Pass `counts` keyed by tab key to show a count pill on a tab. The app header reads
 * "Pharmacy / <tab>" over "Pharmacy" (as drawn); `crumb` replaces the tab name ("Counter · Olaya").
 */
export function PharmacyFrame({
  tab,
  crumb,
  actions,
  counts,
  children,
}: {
  tab?: PharmacyTab
  crumb?: string
  actions?: React.ReactNode
  counts?: Partial<Record<string, number>>
  children?: React.ReactNode
}) {
  const t = useTranslations("pharmacy")
  // The counter is not on the API yet: there the module opens on Products.
  const home = isTabEnabled("pharmacy", "counter") ? PHARMACY_HREF : PRODUCTS_HREF
  usePageTitle(tab ? { title: t("title"), crumbs: [{ label: t("title"), href: home }, { label: crumb ?? t(`tabs.${tab}`), href: tab === "counter" ? PHARMACY_HREF : `${PHARMACY_HREF}/${tab}` }] } : null)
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
