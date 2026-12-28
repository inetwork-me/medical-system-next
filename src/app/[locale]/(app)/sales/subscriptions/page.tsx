import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesSubscriptionsRoute } from "@/modules/sales/subscriptions-route"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("subscriptions") }
}

/** Sales · Subscriptions (`?filter=failed` opens a list tab). */
export default async function SalesSubscriptionsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="subscriptions">
      <Suspense>
        <SalesSubscriptionsRoute />
      </Suspense>
    </TabGuard>
  )
}
