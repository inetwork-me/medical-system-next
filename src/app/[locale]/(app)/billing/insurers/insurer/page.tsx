import { Suspense } from "react"
import { getTranslations } from "next-intl/server"
import { setLocaleFrom } from "@/i18n/set-locale"

import { InsurerRoute } from "@/modules/billing/insurer-route"
import { TabGuard } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("shell.tabs.billing"))("insurers") }
}

/** Billing · Insurer page (`?id=`); part of the Insurers tab (off with it). */
export default async function BillingInsurerPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="insurers">
      <Suspense>
        <InsurerRoute />
      </Suspense>
    </TabGuard>
  )
}
