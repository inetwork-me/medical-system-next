import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesOverviewRoute } from "@/modules/sales/overview-route"
import { TabGuard, salesTitle } from "./tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("overview") }
}

/** Sales · Overview (module home). */
export default async function SalesOverviewTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="overview">
      <SalesOverviewRoute />
    </TabGuard>
  )
}
