import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { NewScanOrder } from "@/modules/imaging/new-order"
import { SampleOnly } from "@/modules/imaging/sample-only"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("imaging.newOrder"))("title") }
}

/** Imaging · New scan order. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <SampleOnly>
      <NewScanOrder />
    </SampleOnly>
  )
}
