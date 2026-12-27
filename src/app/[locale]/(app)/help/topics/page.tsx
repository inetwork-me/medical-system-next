import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { TopicRoute } from "@/modules/help/topic-live"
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
      <TopicRoute />
    </Suspense>
  )
}
