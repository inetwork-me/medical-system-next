import { getTranslations } from "next-intl/server"

import { isTabEnabled } from "@/lib/modules"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

export type TreasuryTab = "overview" | "shifts" | "vouchers" | "deposits" | "custody" | "reconciliation" | "requests" | "ledger" | "reports"

/** Page title: the module ("Treasury") for Overview, the tab name for the others. */
export async function treasuryTitle(tab: TreasuryTab) {
  if (tab === "overview") return (await getTranslations("shell.nav"))("treasury")
  return (await getTranslations("shell.tabs.treasury"))(tab)
}

/** Tab guard: a tab switched off for the branch shows "not available in this branch" on its deep links and inner pages. */
export function TabGuard({ tab, children }: { tab: TreasuryTab; children: React.ReactNode }) {
  if (!isTabEnabled("treasury", tab)) return <ModuleUnavailable id="treasury" tab={tab} />
  return children
}
