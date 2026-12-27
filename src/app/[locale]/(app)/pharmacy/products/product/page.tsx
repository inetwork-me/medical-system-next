import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { PharmacyProductPageRoute } from "@/modules/pharmacy/products-route"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("pharmacy.product"))("title") }
}

/** Pharmacy · Product page (`?id=amlodipine-5`). */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <PharmacyProductPageRoute />
}
