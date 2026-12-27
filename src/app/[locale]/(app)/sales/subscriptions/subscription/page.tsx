import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesSubscriptionRoute } from "@/modules/sales/subscriptions-route"
import { TabGuard, salesTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("subscriptions") }
}

/** Sales · Subscription page (`?id=sub-fahad`); part of the Subscriptions tab. */
export default async function SalesSubscriptionPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="subscriptions">
      <Suspense>
        <SalesSubscriptionRoute />
      </Suspense>
    </TabGuard>
  )
}
