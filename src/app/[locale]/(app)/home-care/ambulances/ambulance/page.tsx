import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { AmbulanceRoute } from "@/modules/home-care/ambulance-route"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("homeCare.ambulance"))("title") }
}

/** HomeCare · Ambulance page (`?id=`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <AmbulanceRoute />
}
