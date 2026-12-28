import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { LedgerRoute } from "@/modules/treasury/ledger/ledger-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("ledger") }
}

/** Treasury · Ledger «دفتر الأستاذ» (v15.1): `?account=1101&period=2026-11`. */
export default async function TreasuryLedgerTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="ledger">
      <Suspense>
        <LedgerRoute />
      </Suspense>
    </TabGuard>
  )
}
