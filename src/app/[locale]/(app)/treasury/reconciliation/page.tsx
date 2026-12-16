import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ReconciliationTab } from "@/modules/treasury/reconciliation"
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
        <ReconciliationTab />
      </Suspense>
    </TabGuard>
  )
}
