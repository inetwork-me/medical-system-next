import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ReportsRoute } from "@/modules/treasury/reports-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("reports") }
}

/** Treasury · Reports library. */
export default async function TreasuryReportsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="reports">
      <Suspense>
        <ReportsRoute />
      </Suspense>
    </TabGuard>
  )
}
