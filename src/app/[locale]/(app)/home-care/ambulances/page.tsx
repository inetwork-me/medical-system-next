import { setLocaleFrom } from "@/i18n/set-locale"

import { AmbulancesRoute } from "@/modules/home-care/ambulances-route"
import { TabGuard, homeCareTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await homeCareTitle("ambulances") }
}

/** HomeCare · Ambulances. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="ambulances">
      <AmbulancesRoute />
    </TabGuard>
  )
}
