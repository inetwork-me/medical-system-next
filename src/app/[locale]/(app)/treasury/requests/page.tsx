import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { RequestsRoute } from "@/modules/treasury/requests-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("requests") }
}

/** Treasury · Requests (decided here, raised in Billing and Sales). */
export default async function TreasuryRequestsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="requests">
      <Suspense>
        <RequestsRoute />
      </Suspense>
    </TabGuard>
  )
}
