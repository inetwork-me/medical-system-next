import { setLocaleFrom } from "@/i18n/set-locale"

import { ProductsRoute } from "@/modules/stock/products-route"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("products") }
}

/** Stock · Products. */
export default async function StockProductsTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="products">
      <ProductsRoute />
    </TabGuard>
  )
}
