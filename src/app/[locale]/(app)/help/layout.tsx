import { setLocaleFrom } from "@/i18n/set-locale"

import { HelpAccess } from "@/modules/help/help-access"

/** Help has no API yet: on a real session its routes show "not available yet" (the sample build keeps the pages). */
export default async function HelpLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <HelpAccess>{children}</HelpAccess>
}
