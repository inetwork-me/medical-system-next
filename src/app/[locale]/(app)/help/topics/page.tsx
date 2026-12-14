import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { TopicPage } from "@/modules/help/learn"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("home") }
}

/** Help · Topic (`?topic=billing`). */
export default async function HelpTopicPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <TopicPage />
    </Suspense>
  )
}
