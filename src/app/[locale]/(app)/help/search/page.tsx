import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SearchRoute } from "@/modules/help/search-live"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("home") }
}

/** Help · Search (HLP-11). The words stand behind the "#", so no server sees them; the sample build reads `?q=`. */
export default async function HelpSearchPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <SearchRoute />
    </Suspense>
  )
}
