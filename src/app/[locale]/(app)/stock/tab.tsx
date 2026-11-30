import { getTranslations } from "next-intl/server"

import { isTabEnabled } from "@/lib/modules"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

export type StockTab = "overview" | "products" | "batches" | "transfers" | "counts" | "purchasing" | "suppliers"

/** Page title: the module ("Stock") for Overview, the tab name for the others. */
export async function stockTitle(tab: StockTab) {
  if (tab === "overview") return (await getTranslations("stock"))("title")
  return (await getTranslations("shell.tabs.stock"))(tab)
}

/** Tab guard: a tab switched off for the branch shows "not available in this branch" on its deep links and inner pages. */
export function TabGuard({ tab, children }: { tab: StockTab; children: React.ReactNode }) {
  if (!isTabEnabled("stock", tab)) return <ModuleUnavailable id="stock" tab={tab} />
  return children
}
