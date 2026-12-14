import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { ArticlePage } from "@/modules/help/learn"
import { helpTitle } from "../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("home") }
}

/** Help · Article (`?slug=send-claims`). */
export default async function HelpArticlePageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <ArticlePage />
    </Suspense>
  )
}
