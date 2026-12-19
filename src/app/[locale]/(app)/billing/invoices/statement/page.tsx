import { Suspense } from "react"
import { getTranslations } from "next-intl/server"
import { setLocaleFrom } from "@/i18n/set-locale"

import { StatementRoute } from "@/modules/billing/statement-route"
import { TabGuard } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("billing.statement"))("title") }
}

/** Billing · Patient statement (`?id=shammari`, v12.1); part of the Invoices tab (off with it). */
export default async function BillingStatementPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="invoices">
      <Suspense>
        <StatementRoute />
      </Suspense>
    </TabGuard>
  )
}
