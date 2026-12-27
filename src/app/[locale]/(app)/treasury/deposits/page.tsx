import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { DepositsRoute } from "@/modules/treasury/deposits-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("deposits") }
}

/** Treasury · Deposits. */
export default async function TreasuryDepositsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="deposits">
      <Suspense>
        <DepositsRoute />
      </Suspense>
    </TabGuard>
  )
}
