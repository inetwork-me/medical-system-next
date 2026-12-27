import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { GuideRoute } from "@/modules/help/guide-live"
import { helpTitle } from "../../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("guides") }
}

/** Help · Al Noor guide reader (`?id=walk-ins-olaya`). */
export default async function HelpGuidePageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <GuideRoute />
    </Suspense>
  )
}
