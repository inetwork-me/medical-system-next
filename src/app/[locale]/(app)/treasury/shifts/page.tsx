import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ShiftsTab } from "@/modules/treasury/shifts"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("shifts") }
}

/** Treasury · Shifts. */
export default async function TreasuryShiftsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="shifts">
      <Suspense>
        <ShiftsTab />
      </Suspense>
    </TabGuard>
  )
}
