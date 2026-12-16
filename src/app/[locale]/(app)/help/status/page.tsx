import { setLocaleFrom } from "@/i18n/set-locale"

import { StatusTab } from "@/modules/help/news"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("status") }
}

/** Help · System status. */
export default async function HelpStatusTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <StatusTab />
  )
}
