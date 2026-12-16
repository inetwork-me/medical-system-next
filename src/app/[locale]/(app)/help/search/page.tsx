import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { SearchPage } from "@/modules/help/learn"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("home") }
}

/** Help · Search (`?q=claim rejected`), with the no-results state. */
export default async function HelpSearchPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <SearchPage />
    </Suspense>
  )
}
