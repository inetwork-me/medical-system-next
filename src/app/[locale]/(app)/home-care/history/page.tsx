import { setLocaleFrom } from "@/i18n/set-locale"

import { HistoryRoute } from "@/modules/home-care/history-route"
import { TabGuard, homeCareTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await homeCareTitle("history") }
}

/** HomeCare · History. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="history">
      <HistoryRoute />
    </TabGuard>
  )
}
