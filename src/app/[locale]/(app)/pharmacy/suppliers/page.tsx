import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacySuppliersRoute } from "@/modules/pharmacy/suppliers-route"
import { TabGuard, pharmacyTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await pharmacyTitle("suppliers") }
}

/** Pharmacy · Suppliers. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="suppliers">
      <PharmacySuppliersRoute />
    </TabGuard>
  )
}
