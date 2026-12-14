import { setLocaleFrom } from "@/i18n/set-locale"

import { HomeCareLiveMap } from "@/modules/home-care/live-map"
import { TabGuard, homeCareTitle } from "./tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await homeCareTitle("map") }
}

/** HomeCare · Live map. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="map">
      <HomeCareLiveMap />
    </TabGuard>
  )
}
