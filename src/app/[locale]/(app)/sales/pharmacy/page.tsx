import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyQueueRoute } from "@/modules/sales/pharmacy-route"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("pharmacy") }
}

/** Sales · Pharmacy queue. */
export default async function SalesPharmacyTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="pharmacy">
      <PharmacyQueueRoute />
    </TabGuard>
  )
}
