import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { AuthCallback } from "@/components/auth/auth-callback"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("auth"))("callback.title"), robots: { index: false } }
}

/** Landing page after "Sign in as" (OWN-06): trades the one-time code in the address `#` for the session cookie. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <AuthCallback />
}
