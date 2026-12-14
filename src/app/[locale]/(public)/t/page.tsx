import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"
import { Suspense } from "react"

import { authMode } from "@/lib/auth-mode"
import { EmptyState } from "@/components/ds/states"

import { TrackingPage } from "@/modules/home-care/tracking/tracking-page"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("homeCare.tracking"))("title") }
}

/**
 * Public ambulance tracking (`/t?token=…`, v16.0): opened from the SMS / WhatsApp link, no login. The token comes from the
 * query string on the client: a `/t/[token]` segment would need every token at build time in the static export.
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  // Home care has no API yet (D99): on the real build the tracking link says so instead of showing a sample ambulance.
  if (authMode() === "api") {
    const t = await getTranslations("common.availability")
    return <EmptyState icon="info-circle" title={t("notAvailable")} className="py-24" />
  }
  return (
    <Suspense fallback={null}>
      <TrackingPage />
    </Suspense>
  )
}
