import { setLocaleFrom } from "@/i18n/set-locale"

import { GuidesRoute } from "@/modules/help/guides-live"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("guides") }
}

/** Help · the clinic's own guides (HLP-05). */
export default async function HelpGuidesTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <GuidesRoute />
  )
}
