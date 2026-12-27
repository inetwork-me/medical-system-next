import { setLocaleFrom } from "@/i18n/set-locale"

import { StatusRoute } from "@/modules/help/status-live"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("status") }
}

/** Help · System status. */
export default async function HelpStatusTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <StatusRoute />
  )
}
