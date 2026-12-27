import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { HandoverRoute } from "@/modules/treasury/shifts-route"
import { TabGuard, treasuryTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("shifts") }
}

/** Treasury · Handover (`?id=SH-2612-030`); part of the Shifts tab. */
export default async function TreasuryHandoverPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="shifts">
      <Suspense>
        <HandoverRoute />
      </Suspense>
    </TabGuard>
  )
}
