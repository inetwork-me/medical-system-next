import { setLocaleFrom } from "@/i18n/set-locale"

import { PharmacyPnlRoute } from "@/modules/pharmacy/pnl-route"
import { TabGuard, pharmacyTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await pharmacyTitle("pnl") }
}

/** Pharmacy · Profit & loss. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="pnl">
      <PharmacyPnlRoute />
    </TabGuard>
  )
}
