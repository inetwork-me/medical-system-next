import { setLocaleFrom } from "@/i18n/set-locale"
import dynamic from "next/dynamic"
import { getTranslations } from "next-intl/server"
import { Suspense } from "react"

import { authMode } from "@/lib/auth-mode"
import { TrackingFrame } from "@/modules/home-care/tracking/tracking-frame"

/* The page on the API and the sample page load apart: a patient's phone never gets the sample data or the drawn map. */
const TrackingLive = dynamic(() => import("@/modules/home-care/tracking/tracking-live").then((m) => m.TrackingLive))
const TrackingPage = dynamic(() => import("@/modules/home-care/tracking/tracking-page").then((m) => m.TrackingPage))

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  const t = await getTranslations("homeCare.tracking")
  // No live map is connected, so the title on the API does not promise one. Never in a search engine, and the key in the address goes to no other site.
  return { title: t(authMode() === "api" ? "titleNoMap" : "title"), robots: { index: false, follow: false }, referrer: "no-referrer" as const }
}

/**
 * Public ambulance tracking (`/t?token=…`, v16.0): opened from the SMS / WhatsApp link, no login. The token comes from the
 * query string on the client: a `/t/[token]` segment would need every token at build time in the static export.
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  if (authMode() === "api")
    return (
      <TrackingFrame>
        <TrackingLive />
      </TrackingFrame>
    )
  return (
    <Suspense fallback={null}>
      <TrackingPage />
    </Suspense>
  )
}
