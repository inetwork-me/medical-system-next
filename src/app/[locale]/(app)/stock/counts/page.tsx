import { setLocaleFrom } from "@/i18n/set-locale"

import { CountsRoute } from "@/modules/stock/counts-route"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("counts") }
}

/** Stock · Counts (opens the current count). */
export default async function StockCountsTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="counts">
      <CountsRoute />
    </TabGuard>
  )
}
