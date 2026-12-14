import { hasLocale } from "next-intl"
import { setRequestLocale } from "next-intl/server"
import { notFound } from "next/navigation"

import { routing } from "@/i18n/routing"

/**
 * Public pages for patients (v16.0): no sign-in, no app shell, no auth gate. Today: the ambulance tracking page `/t`. The
 * hospital's identity is in each page's header and "Powered by Nabdi" in its footer.
 */
export default async function PublicLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params
  if (!hasLocale(routing.locales, locale)) notFound()
  setRequestLocale(locale)
  return <div className="min-h-dvh bg-background">{children}</div>
}
