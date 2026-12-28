"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { usePathname } from "@/i18n/navigation"
import { activeModule, activeTab } from "@/lib/modules"
import { useIsMobile } from "@/hooks/use-media-query"
import { startFlow, screenFlows, useFlowText } from "@/components/flows/flow-host"
import type { FlowDef } from "@/components/flows/logic"
import { Icon } from "@/components/ds/icon"
import { Drawer, DrawerBody, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"

/** What the sample panel and the panel on the API share. */

export function helpKey(pathname: string): string {
  if (/\/(eyes|dental)(\/|$|\?)/.test(pathname)) return "eyesdental"
  if (pathname === "/help" || pathname.startsWith("/help/")) return "help"
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings"
  return activeModule(pathname)?.id ?? "dashboard"
}

/**
 * Guided workflows for a page (v17.0): the module's, the current tab's first; hidden when the module, tab or permission isn't there.
 * Settings isn't in the module registry: its flows are keyed by the settings page ("/settings/users" → "users").
 */
export function flowsFor(pathname: string): FlowDef[] {
  const key = helpKey(pathname)
  if (key === "help") return []
  if (key === "settings") return screenFlows("settings", pathname.split("/")[2]).slice(0, 4)
  const m = activeModule(pathname)
  return screenFlows(m?.id, m ? activeTab(m, pathname)?.key : undefined).slice(0, 4)
}

/** Starts a guide after the panel has closed (so the spotlight isn't under it). */
export const startAfterClose = (close: () => void, id: string) => {
  close()
  window.setTimeout(() => startFlow(id), 350)
}

/** One "Do it step by step" row: title, minutes · who it's for. */
export function FlowRow({ f, onStart, className }: { f: FlowDef; onStart: () => void; className?: string }) {
  const t = useTranslations("help.panel")
  const x = useFlowText(f)
  return (
    <button type="button" className={className} onClick={onStart}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Icon name="routing-2" size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm text-foreground">{x.title}</span>
        <span className="text-xs text-muted-foreground">{t("flowLine", { mins: t("mins", { n: f.minutes }), role: x.role })}</span>
      </span>
      <span className="shrink-0 text-xs font-medium text-primary">{t("start")}</span>
    </button>
  )
}

/** Panel subtitle: the page's name ("Billing › Claims", "Home"). */
export function useScreenName() {
  const pathname = usePathname()
  const t = useTranslations("shell")
  const th = useTranslations("help")
  const m = activeModule(pathname)
  if (pathname === "/help" || pathname.startsWith("/help/")) return t("nav.help")
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return t("nav.settings")
  if (!m || m.id === "dashboard") return th("panel.home")
  const label = t(`nav.${m.labelKey}` as "nav.dashboard")
  const tab = activeTab(m, pathname)
  if (tab && tab.href !== m.href) return `${label} › ${t(`tabs.${m.id}.${tab.key}` as "tabs.patients.list")}`
  return label
}

/**
 * The panel's frame: drawer 420 at the inline end on desktop / tablet (dimmed backdrop, Esc and outside click close it), bottom sheet on mobile.
 * `footer` gets whether the buttons are full width.
 */
export function HelpPanelFrame({ open, onOpenChange, footer, children }: { open: boolean; onOpenChange: (o: boolean) => void; footer: (wide: boolean) => React.ReactNode; children: React.ReactNode }) {
  const t = useTranslations("help.panel")
  const mobile = useIsMobile()
  const screen = useScreenName()
  const header = (
    <div className="flex items-start gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
        <Icon name="message-question" size={20} />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-lg font-semibold text-foreground">{t("title")}</span>
        <span className="text-xs text-muted-foreground">{screen}</span>
      </div>
    </div>
  )
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle className="sr-only">{t("title")}</DrawerTitle>
            {header}
          </DrawerHeader>
          <DrawerBody>{children}</DrawerBody>
          <DrawerFooter className="flex-col">{footer(true)}</DrawerFooter>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="end" className="w-[420px] gap-0 sm:max-w-[420px]">
        <SheetTitle className="sr-only">{t("title")}</SheetTitle>
        <div className="border-b p-5 pe-12">{header}</div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        <div className="flex justify-end gap-2 border-t p-4">{footer(false)}</div>
      </SheetContent>
    </Sheet>
  )
}
