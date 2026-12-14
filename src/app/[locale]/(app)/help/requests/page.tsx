import { setLocaleFrom } from "@/i18n/set-locale"

import { RequestsTab } from "@/modules/help/requests"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("requests") }
}

/** Help · Support requests. */
export default async function HelpRequestsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <RequestsTab />
  )
}
