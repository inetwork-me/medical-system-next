import { setLocaleFrom } from "@/i18n/set-locale"

import { ContractsRoute } from "@/modules/billing/contracts-route"
import { TabGuard, billingTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await billingTitle("contracts") }
}

/** Billing · Contracts. */
export default async function BillingContractsPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="contracts">
      <ContractsRoute />
    </TabGuard>
  )
}
