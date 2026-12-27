import { setLocaleFrom } from "@/i18n/set-locale"

import { OverviewRoute } from "@/modules/stock/overview-route"
import { TabGuard, stockTitle } from "./tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("overview") }
}

/** Stock · Overview (module home). */
export default async function StockOverviewTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="overview">
      <OverviewRoute />
    </TabGuard>
  )
}
