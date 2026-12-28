import { setLocaleFrom } from "@/i18n/set-locale"

import { SalesAccountsRoute } from "@/modules/sales/accounts-route"
import { TabGuard, salesTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("accounts") }
}

/** Sales · Business accounts. */
export default async function SalesAccountsTabRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="accounts">
      <SalesAccountsRoute />
    </TabGuard>
  )
}
