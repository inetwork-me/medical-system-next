import { getTranslations } from "next-intl/server"

import { isTabEnabled } from "@/lib/modules"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

export type SalesTab = "overview" | "counter" | "pharmacy" | "orders" | "subscriptions" | "accounts" | "offers"

/** Page title: the module ("Sales") for Overview, the tab name for the others. */
export async function salesTitle(tab: SalesTab) {
  if (tab === "overview") return (await getTranslations("sales"))("title")
  return (await getTranslations("shell.tabs.sales"))(tab)
}

/**
 * Tab guard: a tab switched off for the branch shows "not available in this branch" on its deep links and inner pages.
 * Pharmacy is off with Stock, too.
 */
export function TabGuard({ tab, children }: { tab: SalesTab; children: React.ReactNode }) {
  if (!isTabEnabled("sales", tab)) return <ModuleUnavailable id="sales" tab={tab} />
  return children
}
