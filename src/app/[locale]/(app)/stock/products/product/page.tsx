import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ProductPageRoute } from "@/modules/stock/products-route"
import { TabGuard, stockTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("products") }
}

/** Stock · Product page (`?id=amlodipine-5`); part of the Products tab (off with it). */
export default async function StockProductPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="products">
      <Suspense>
        <ProductPageRoute />
      </Suspense>
    </TabGuard>
  )
}
