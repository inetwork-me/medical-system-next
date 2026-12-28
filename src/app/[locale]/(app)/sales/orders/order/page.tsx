import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesOrderRoute } from "@/modules/sales/order-route"
import { TabGuard, salesTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("orders") }
}

/** Sales · Order page (`?id=S-2612-0041`); part of the Orders tab. */
export default async function SalesOrderPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="orders">
      <Suspense>
        <SalesOrderRoute />
      </Suspense>
    </TabGuard>
  )
}
