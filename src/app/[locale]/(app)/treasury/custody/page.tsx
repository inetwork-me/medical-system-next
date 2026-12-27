import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { CustodyRoute } from "@/modules/treasury/custody-route"
import { TabGuard, treasuryTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await treasuryTitle("custody") }
}

/** Treasury · Custody. */
export default async function TreasuryCustodyTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="custody">
      <Suspense>
        <CustodyRoute />
      </Suspense>
    </TabGuard>
  )
}
