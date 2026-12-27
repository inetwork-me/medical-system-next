import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesAccountRoute } from "@/modules/sales/accounts-route"
import { TabGuard, salesTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("accounts") }
}

/** Sales · Account page (`?id=`); part of the Business accounts tab. */
export default async function SalesAccountPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="accounts">
      <Suspense>
        <SalesAccountRoute />
      </Suspense>
    </TabGuard>
  )
}
