import type { Metadata } from "next"
import { getTranslations } from "next-intl/server"

import { setLocaleFrom } from "@/i18n/set-locale"
import { STATIC_EXPORT } from "@/lib/static"

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ no?: string | string[] }> }

/** Browser title of the plan pages: "PT-0001 · Plan of care". The static export has no query string on the server, so it leaves the number out. */
export async function planMetadata({ params, searchParams }: Props): Promise<Metadata> {
  await setLocaleFrom(params)
  const title = (await getTranslations("physiotherapy.plan"))("mobileTitle")
  const no = STATIC_EXPORT ? undefined : (await searchParams).no
  return { title: typeof no === "string" && /^PT-\d{1,10}$/.test(no.trim()) ? `${no.trim()} · ${title}` : title }
}
