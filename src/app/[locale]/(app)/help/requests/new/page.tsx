import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { NewRequestRoute } from "@/modules/help/request-new-live"
import { helpTitle } from "../../title"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await helpTitle("requests") }
}

/** Help · New request (`?area=billing` pre-fills Where, `?type=idea`). */
export default async function HelpNewRequestPageRoute({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <Suspense>
      <NewRequestRoute />
    </Suspense>
  )
}
