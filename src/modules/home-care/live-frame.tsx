"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { moduleById } from "@/config/modules"
import { usePathname } from "@/i18n/navigation"
import { activeTab, moduleHome } from "@/lib/modules"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"

/**
 * App header on the module tabs: "Home care / <tab>" over "Home care", as drawn (the shell's default would read
 * "Home / Home care"). Same pattern as Pharmacy's frame.
 */
export function useHomeCareTitle() {
  const t = useTranslations("homeCare")
  const pathname = usePathname()
  const mod = moduleById("homeCare")
  const tab = activeTab(mod, pathname)
  usePageTitle(tab ? { title: t("title"), crumbs: [{ label: t("title"), href: moduleHome(mod) }, { label: t(`tabs.${tab.key as "map" | "ambulances" | "requests" | "history"}`), href: tab.href }] } : null)
}

/** The frame of the tabs on the API: the same tab row and title as the sample frame, without its sample dialogs and clock. */
export function HomeCareLiveFrame({ actions, children }: { actions?: React.ReactNode; children: React.ReactNode }) {
  useHomeCareTitle()
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="homeCare" always />} actions={actions} />
      {children}
    </PageContainer>
  )
}
