import { Suspense } from "react"
import { getTranslations } from "next-intl/server"
import { setLocaleFrom } from "@/i18n/set-locale"

import { TemplateEditorRoute } from "@/modules/billing/template-editor-route"
import { TabGuard } from "../../../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("billing.templateEditor"))("mobileTitle") }
}

/** Billing · Template editor (`?id=12&v=4`); part of the Contracts tab (off with it). */
export default async function BillingTemplateEditorPage({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="contracts">
      <Suspense>
        <TemplateEditorRoute />
      </Suspense>
    </TabGuard>
  )
}
