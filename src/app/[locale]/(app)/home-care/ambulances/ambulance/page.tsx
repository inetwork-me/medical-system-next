import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { AmbulancePage } from "@/modules/home-care/ambulance-page"
import { SampleOnly } from "@/modules/home-care/live-frame"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("homeCare.ambulance"))("title") }
}

/** HomeCare · Ambulance page (`?id=AMB-02`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <SampleOnly>
      <AmbulancePage />
    </SampleOnly>
  )
}
