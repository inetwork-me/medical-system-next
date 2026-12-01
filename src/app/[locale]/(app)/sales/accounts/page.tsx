import { setLocaleFrom } from "@/i18n/set-locale"

import { AccountsTab } from "@/modules/sales/accounts"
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
      <AccountsTab />
    </TabGuard>
  )
}
