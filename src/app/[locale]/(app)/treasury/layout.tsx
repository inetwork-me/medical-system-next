import { setLocaleFrom } from "@/i18n/set-locale"

import { isModuleEnabled } from "@/lib/modules"
import { ModuleAccess } from "@/components/shell/permissions"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"
import { TreasuryDenied } from "@/modules/treasury/live-parts"

/** Module guard: when Treasury is off for this branch, its deep links show "not available in this branch". */
export default async function TreasuryLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (!isModuleEnabled("treasury")) return <ModuleUnavailable id="treasury" />
  return <ModuleAccess id="treasury" denied={<TreasuryDenied />}>{children}</ModuleAccess>
}
