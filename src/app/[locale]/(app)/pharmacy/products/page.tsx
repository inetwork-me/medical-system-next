import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyProducts } from "@/modules/pharmacy/products"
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
      <PharmacyProducts />
    </TabGuard>
  )
}
