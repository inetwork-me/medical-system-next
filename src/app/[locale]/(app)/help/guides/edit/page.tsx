import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { GuideEditorRoute } from "@/modules/help/guide-edit-live"
import { helpTitle } from "../../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("guides") }
}

/** Help · Al Noor guide editor (`?id=…`); New guide creates a draft and opens it here. */
export default async function HelpGuideEditorRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <GuideEditorRoute />
    </Suspense>
  )
}
