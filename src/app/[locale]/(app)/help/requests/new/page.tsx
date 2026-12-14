import { Suspense } from "react"
import { setLocaleFrom } from "@/i18n/set-locale"

import { NewRequestPage } from "@/modules/help/requests"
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
      <NewRequestPage />
    </Suspense>
  )
}
