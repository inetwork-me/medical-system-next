import { Suspense } from "react"
import { getTranslations } from "next-intl/server"
import { setLocaleFrom } from "@/i18n/set-locale"

import { TemplatesRoute } from "@/modules/billing/templates-route"
import { TabGuard } from "../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("billing.templates"))("pageTitle") }
}

/** Billing · Contract templates (`?id=partner-reference-lab@3`); part of the Contracts tab (off with it). */
export default async function BillingTemplatesPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="contracts">
      <Suspense>
        <TemplatesRoute />
      </Suspense>
    </TabGuard>
  )
}
