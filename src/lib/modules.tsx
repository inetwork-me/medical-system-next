import type { ReactNode } from "react"

import { branchConfig } from "@/config/branches"
import { MODULE_FALLBACKS, MODULES, type ModuleDef, type ModuleId, type ModuleTab } from "@/config/modules"
import { can } from "@/lib/permissions"

/** Is a module switched on for the active branch? */
export function isModuleEnabled(id: ModuleId) {
  return !branchConfig().hiddenModules.includes(id)
}

/** Enabled modules, in registry order. */
export function enabledModules(): ModuleDef[] {
  return MODULES.filter((m) => isModuleEnabled(m.id))
}

/**
 * Modules the signed-in user sees in the navigation: on for the branch and granted View in the permission matrix
 * (Settings › Roles and access). Dashboard is always there. A module without a tab the user may open is left out.
 */
export function visibleModules(): ModuleDef[] {
  return enabledModules().filter((m) => can(m.id, "view") && (!m.tabs?.length || moduleTabs(m).length > 0))
}

/** Tabs of a module that are on for the branch ("patients.payments" can be hidden), also those the user may not open. */
const branchTabs = (m: ModuleDef): ModuleTab[] => (m.tabs ?? []).filter((t) => !branchConfig().hiddenTabs.includes(`${m.id}.${t.key}`) && (!t.needs || isModuleEnabled(t.needs)))

const isTabClosed = (id: ModuleId, key: string) => !!branchConfig().closedTabs?.includes(`${id}.${key}`)

/** Tabs of a module for the navigation: on for the branch, and the signed-in user may open them. */
export function moduleTabs(m: ModuleDef): ModuleTab[] {
  return branchTabs(m).filter((t) => !isTabClosed(m.id, t.key))
}

/** Where a module's nav item goes: its home tab, or the first tab left on when the home tab is off for the branch. */
export function moduleHome(m: ModuleDef): string {
  const tabs = moduleTabs(m)
  if (!m.tabs?.length || tabs.some((t) => t.href === m.href)) return m.href
  return tabs[0]?.href ?? m.href
}

/** Is a module tab or record tab ("patients.eyes") on for the active branch? Off with its module, too. */
export function isTabEnabled(id: ModuleId, key: string) {
  const needs = MODULES.find((m) => m.id === id)?.tabs?.find((t) => t.key === key)?.needs
  return isModuleEnabled(id) && !branchConfig().hiddenTabs.includes(`${id}.${key}`) && (!needs || isModuleEnabled(needs))
}

/** On for the branch and open to the signed-in user: for what leads into a tab. The tab's own page says "no access" when it is closed. */
export const isTabOpen = (id: ModuleId, key: string) => isTabEnabled(id, key) && !isTabClosed(id, key)

/** Renders children only when that tab is on — wrap every button that opens a specialty tab or workspace. */
export function IfTab({ module, tab, children, fallback = null }: { module: ModuleId; tab: string; children: ReactNode; fallback?: ReactNode }) {
  return <>{isTabOpen(module, tab) && can(module, "view") ? children : fallback}</>
}

/**
 * Renders children only when the module is on — wrap every cross-module action with it,
 * e.g. <IfModule id="appointments"><Button>Book visit</Button></IfModule>.
 */
export function IfModule({ id, children, fallback = null }: { id: ModuleId; children: ReactNode; fallback?: ReactNode }) {
  // A control into a module the user may not view would lead to "no access": hide it like a branch-hidden module.
  return <>{isModuleEnabled(id) && can(id, "view") ? children : fallback}</>
}

/** Longest-prefix match of a pathname (without locale) against module hrefs. */
export function activeModule(pathname: string): ModuleDef | undefined {
  return MODULES.filter((m) => pathname === m.href || pathname.startsWith(m.href + "/")).sort(
    (a, b) => b.href.length - a.href.length
  )[0]
}

/** Active tab of a module: exact match first, else the longest matching prefix (detail pages stay on "list"). A tab the user may not open counts too: its page keeps its own title. */
export function activeTab(m: ModuleDef, pathname: string): ModuleTab | undefined {
  const tabs = branchTabs(m)
  return (
    tabs.find((t) => t.href === pathname) ??
    tabs.find((t) => t.detail && (pathname === t.detail || pathname.startsWith(t.detail + "/"))) ??
    tabs
      .filter((t) => t.href !== m.href && pathname.startsWith(t.href + "/"))
      .sort((a, b) => b.href.length - a.href.length)[0] ??
    tabs.find((t) => t.href === m.href)
  )
}

/** Where links into an off module go instead: its declared replacement when that one is on and visible, else nowhere (hide). */
export function fallbackHref(id: ModuleId): string | undefined {
  const f = MODULE_FALLBACKS[id]
  if (!f.href || !f.via) return undefined
  if (!isModuleEnabled(f.via) || !can(f.via, "view")) return undefined
  // The fallback may be one tab of that module (Pharmacy → Sales › Pharmacy): if that tab is off or closed to the user, go to the
  // module's own home instead of a page that isn't there.
  const via = MODULES.find((m) => m.id === f.via)
  const tab = via?.tabs?.find((t) => t.href === f.href)
  if (via && tab && !isTabOpen(f.via, tab.key)) return moduleHome(via)
  return f.href
}

/** Where a saved start page lands (D576): the first tab the user may open in its module, or Dashboard when the module is off or closed. */
export function startPageFor(saved: string): string {
  const id = activeModule(saved)?.id
  const m = visibleModules().find((x) => x.id === id)
  return m ? moduleHome(m) : "/dashboard"
}

/** The module tab a path belongs to, even when that tab is off for the branch (for the "not here" page). */
export function tabForPath(m: ModuleDef, pathname: string): ModuleTab | undefined {
  return (m.tabs ?? [])
    .filter((t) => pathname === t.href || (t.href !== m.href && pathname.startsWith(t.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
