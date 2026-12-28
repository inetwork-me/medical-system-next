import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesOrdersRoute } from "@/modules/sales/orders-route"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("orders") }
}

/** Sales · Orders (`?channel=online` opens a channel). */
export default async function SalesOrdersTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="orders">
      <Suspense>
        <SalesOrdersRoute />
      </Suspense>
    </TabGuard>
  )
}
