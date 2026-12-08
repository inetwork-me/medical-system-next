import { getTranslations } from "next-intl/server"

import { isTabEnabled } from "@/lib/modules"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

export type PharmacyTab = "counter" | "products" | "batches" | "pnl" | "suppliers"

/** Page title: the module for its home tab (counter), the tab name for the others. */
export async function pharmacyTitle(tab: PharmacyTab) {
  if (tab === "counter") return (await getTranslations("shell.nav"))("pharmacy")
  return (await getTranslations("shell.tabs.pharmacy"))(tab)
}

/** Tab guard: a tab switched off for the branch shows "not available in this branch" on its deep links and inner pages. */
export function TabGuard({ tab, children }: { tab: PharmacyTab; children: React.ReactNode }) {
  if (!isTabEnabled("pharmacy", tab)) return <ModuleUnavailable id="pharmacy" tab={tab} />
  return children
}
