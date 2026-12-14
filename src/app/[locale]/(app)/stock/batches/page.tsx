import { setLocaleFrom } from "@/i18n/set-locale"

import { BatchesTab } from "@/modules/stock/operations"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("batches") }
}

/** Stock · Batches and expiry. */
export default async function StockBatchesTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="batches">
      <BatchesTab />
    </TabGuard>
  )
}
