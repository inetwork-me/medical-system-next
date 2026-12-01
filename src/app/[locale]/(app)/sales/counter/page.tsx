import { setLocaleFrom } from "@/i18n/set-locale"

import { CounterTab } from "@/modules/sales/counter"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("counter") }
}

/** Sales · Counter (POS). */
export default async function SalesCounterTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="counter">
      <CounterTab />
    </TabGuard>
  )
}
