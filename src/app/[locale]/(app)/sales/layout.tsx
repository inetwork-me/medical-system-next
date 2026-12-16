import { setLocaleFrom } from "@/i18n/set-locale"

import { isModuleEnabled } from "@/lib/modules"
import { ModuleAccess } from "@/components/shell/permissions"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

/** Module guard: when Sales is off for this branch, its deep links show "not available in this branch". */
export default async function SalesLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (!isModuleEnabled("sales")) return <ModuleUnavailable id="sales" />
  return <ModuleAccess id="sales">{children}</ModuleAccess>
}
