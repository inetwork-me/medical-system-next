import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { AccountPage } from "@/modules/sales/accounts"
import { TabGuard, salesTitle } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await salesTitle("accounts") }
}

/** Sales · Account page (`?id=najd`); part of the Business accounts tab. */
export default async function SalesAccountPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="accounts">
      <Suspense>
        <AccountPage />
      </Suspense>
    </TabGuard>
  )
}
