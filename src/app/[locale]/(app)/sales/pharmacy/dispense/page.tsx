import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { DispenseRoute } from "@/modules/sales/pharmacy-route"
import { TabGuard, salesTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("pharmacy") }
}

/** Sales · Dispense (`?rx=RX-2611-0844`); part of the Pharmacy tab (off with it, and with Stock). */
export default async function SalesDispensePageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="pharmacy">
      <Suspense>
        <DispenseRoute />
      </Suspense>
    </TabGuard>
  )
}
