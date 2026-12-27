import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyCounterRoute } from "@/modules/pharmacy/counter-route"
import { TabGuard, pharmacyTitle } from "./tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await pharmacyTitle("counter") }
}

/** Pharmacy · Counter. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="counter">
      <PharmacyCounterRoute />
    </TabGuard>
  )
}
