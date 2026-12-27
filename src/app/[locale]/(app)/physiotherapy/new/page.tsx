import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { NewPlanRoute } from "@/modules/physiotherapy/new-plan-route"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("physiotherapy.newPlan"))("title") }
}

/** Physiotherapy · New plan of care. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <NewPlanRoute />
}
