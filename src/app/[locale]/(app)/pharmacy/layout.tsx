import { setLocaleFrom } from "@/i18n/set-locale"

import { isModuleEnabled } from "@/lib/modules"
import { ModuleAccess } from "@/components/shell/permissions"
import { ModuleUnavailable } from "@/components/shell/module-unavailable"

/** Module guard (v16.0): when Pharmacy is off for this branch, its deep links show "not available in this branch". */
export default async function PharmacyLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (!isModuleEnabled("pharmacy")) return <ModuleUnavailable id="pharmacy" />
  return <ModuleAccess id="pharmacy">{children}</ModuleAccess>
}
