import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { OverviewRoute } from "@/modules/treasury/overview-route"
import { TabGuard, treasuryTitle } from "./tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("overview") }
}

/** Treasury · Overview (module home): the treasury dashboard. */
export default async function TreasuryOverviewTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="overview">
      <Suspense>
        <OverviewRoute />
      </Suspense>
    </TabGuard>
  )
}
