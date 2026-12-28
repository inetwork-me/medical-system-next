import { setLocaleFrom } from "@/i18n/set-locale"

import { HomeRoute } from "@/modules/help/home-live"
import { helpTitle } from "./title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("home") }
}

/** Help & support · Home. */
export default async function HelpHelpHomeRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <HomeRoute />
  )
}
