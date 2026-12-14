import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyCounter } from "@/modules/pharmacy/counter"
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
      <PharmacyCounter />
    </TabGuard>
  )
}
