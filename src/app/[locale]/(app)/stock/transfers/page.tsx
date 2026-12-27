import { setLocaleFrom } from "@/i18n/set-locale"

import { TransfersRoute } from "@/modules/stock/transfers-route"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("transfers") }
}

/** Stock · Transfers between branches. */
export default async function StockTransfersTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="transfers">
      <TransfersRoute />
    </TabGuard>
  )
}
