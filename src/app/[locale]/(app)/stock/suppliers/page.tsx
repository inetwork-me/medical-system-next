import { setLocaleFrom } from "@/i18n/set-locale"

import { SuppliersRoute } from "@/modules/stock/suppliers-route"
import { TabGuard, stockTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await stockTitle("suppliers") }
}

/** Stock · Suppliers. */
export default async function StockSuppliersTabPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="suppliers">
      <SuppliersRoute />
    </TabGuard>
  )
}
