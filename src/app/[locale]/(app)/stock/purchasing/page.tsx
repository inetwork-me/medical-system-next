import { setLocaleFrom } from "@/i18n/set-locale"

import { PurchasingTab } from "@/modules/stock/operations"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("purchasing") }
}

/** Stock · Purchasing (purchase orders). */
export default async function StockPurchasingTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="purchasing">
      <PurchasingTab />
    </TabGuard>
  )
}
