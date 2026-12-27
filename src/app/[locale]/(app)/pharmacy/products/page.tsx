import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyProductsRoute } from "@/modules/pharmacy/products-route"
import { TabGuard, pharmacyTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await pharmacyTitle("products") }
}

/** Pharmacy · Products. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="products">
      <PharmacyProductsRoute />
    </TabGuard>
  )
}
