import { setLocaleFrom } from "@/i18n/set-locale"

import { GuidesTab } from "@/modules/help/guides"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("guides") }
}

/** Help · Al Noor guides. */
export default async function HelpGuidesTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <GuidesTab />
  )
}
