import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { PoPage } from "@/modules/stock/operations"
import { TabGuard, stockTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("purchasing") }
}

/** Stock · Purchase order / Receive (`?id=PO-2611-021`); part of the Purchasing tab. */
export default async function StockPoPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="purchasing">
      <Suspense>
        <PoPage />
      </Suspense>
    </TabGuard>
  )
}
