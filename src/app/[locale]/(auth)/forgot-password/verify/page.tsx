import { setLocaleFrom } from "@/i18n/set-locale"
import { getTranslations } from "next-intl/server"

import { VerifyForm } from "@/components/auth/verify-form"
import { authMode } from "@/lib/auth-mode"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: (await getTranslations("auth"))("otp.reset.title") }
}

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return <VerifyForm kind="reset" mode={authMode()} />
}
