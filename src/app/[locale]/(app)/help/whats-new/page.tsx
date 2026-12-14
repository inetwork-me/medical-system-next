import { setLocaleFrom } from "@/i18n/set-locale"

import { NewsTab } from "@/modules/help/news"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("news") }
}

/** Help · What's new. */
export default async function HelpNewsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <NewsTab />
  )
}
