import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { RequestRoute } from "@/modules/help/request-live"
import { helpTitle } from "../../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("requests") }
}

/** Help · Request thread (`?id=SR-2611-0231`). */
export default async function HelpRequestPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <RequestRoute />
    </Suspense>
  )
}
