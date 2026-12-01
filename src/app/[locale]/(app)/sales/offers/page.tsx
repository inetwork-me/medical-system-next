import { setLocaleFrom } from "@/i18n/set-locale"

import { OffersTab } from "@/modules/sales/offers"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("offers") }
}

/** Sales · Offers and loyalty. */
export default async function SalesOffersTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="offers">
      <OffersTab />
    </TabGuard>
  )
}
