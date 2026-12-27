import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ReconciliationRoute } from "@/modules/treasury/reconciliation-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("reconciliation") }
}

/** Treasury · Reconciliation. */
export default async function TreasuryReconciliationTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="reconciliation">
      <Suspense>
        <ReconciliationRoute />
      </Suspense>
    </TabGuard>
  )
}
