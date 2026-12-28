"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { moduleById } from "@/config/modules"
import { Link, usePathname } from "@/i18n/navigation"
import { activeTab, moduleHome } from "@/lib/modules"
import { EmptyState } from "@/components/ds/states"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { usePageTitle } from "@/components/shell/page-title"
import { useAuthMode } from "@/components/shell/session"
import { Button } from "@/components/ui/button"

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

/** A page that is not on the API yet: a real session is told so and sent to the module's first live page, never shown sample data. */
export function SampleOnly({ children }: { children: React.ReactNode }) {
  const tc = useTranslations("common.availability")
  const ts = useTranslations("shell")
  if (useAuthMode() !== "api") return children
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card">
        <EmptyState
          icon="ambulance"
          title={tc("notAvailable")}
          className="py-16"
          actions={
            <Button variant="outline" asChild>
              <Link href={moduleHome(moduleById("homeCare"))}>{ts("nav.homeCare")}</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
