import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyBatchesRoute } from "@/modules/pharmacy/batches-route"
import { TabGuard, pharmacyTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await pharmacyTitle("batches") }
}

/** Pharmacy · Batches & expiry. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="batches">
      <PharmacyBatchesRoute />
    </TabGuard>
  )
}
