import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { VouchersTab } from "@/modules/treasury/vouchers"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("vouchers") }
}

/** Treasury · Vouchers. */
export default async function TreasuryVouchersTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="vouchers">
      <Suspense>
        <VouchersTab />
      </Suspense>
    </TabGuard>
  )
}
