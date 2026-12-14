import { getTranslations } from "next-intl/server"

import { isTabEnabled } from "@/lib/modules"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

export type HomeCareTab = "map" | "ambulances" | "requests" | "history"

/** Page title: the module for its home tab (map), the tab name for the others. */
export async function homeCareTitle(tab: HomeCareTab) {
  if (tab === "map") return (await getTranslations("shell.nav"))("homeCare")
  return (await getTranslations("shell.tabs.homeCare"))(tab)
}

/** Tab guard: a tab switched off for the branch shows "not available in this branch" on its deep links and inner pages. */
export function TabGuard({ tab, children }: { tab: HomeCareTab; children: React.ReactNode }) {
  if (!isTabEnabled("homeCare", tab)) return <ModuleUnavailable id="homeCare" tab={tab} />
  return children
}
