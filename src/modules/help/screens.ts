"use client"

import { useTranslations } from "next-intl"

import { moduleTabs, visibleModules } from "@/lib/modules"
import type { ModuleDef } from "@/config/modules"

export type HelpScreen = { path: string; name: string }
export type HelpScreenGroup = { module: string; name: string; screens: HelpScreen[] }

/**
 * The pages a guide may point to or show on (HLP-06, HLP-07): every tab of every module that is live and on at the branch, and that the signed-in
 * person may open. A page that is not in this list is not offered to that person.
 */
export function useHelpScreens() {
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs")
  const of = (m: ModuleDef): HelpScreenGroup => {
    const name = tn(m.labelKey as "dashboard")
    const tabs = moduleTabs(m)
    return { module: m.id, name, screens: tabs.length > 0 ? tabs.map((t) => ({ path: t.href, name: tt(`${m.id}.${t.key}` as "patients.list") })) : m.tabs ? [] : [{ path: m.href, name }] }
  }
  const groups = visibleModules()
    .map(of)
    .filter((g) => g.screens.length > 0)
  /** "Billing › Invoices", or null when the person may not open that page or it is not live. */
  const nameOf = (path: string): string | null => {
    for (const g of groups) {
      const s = g.screens.find((x) => x.path === path)
      if (s) return s.name === g.name ? g.name : `${g.name} › ${s.name}`
    }
    return null
  }
  return { groups, nameOf }
}
