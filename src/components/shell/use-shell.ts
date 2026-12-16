"use client"

import { useLocale, useTranslations } from "next-intl"

import { usePathname, useRouter } from "@/i18n/navigation"
import { api } from "@/lib/api"
import { activeModule } from "@/lib/modules"
import type { ModuleDef } from "@/config/modules"
import { useAuthMode } from "./session"

/** Switches EN ↔ AR on the same page (header button, user menu, More sheet; prototype: navigate to the twin frame). */
export function useLocaleSwitch() {
  const locale = useLocale()
  const router = useRouter()
  const pathname = usePathname()
  const other = locale === "ar" ? "en" : "ar"
  const mode = useAuthMode()
  return {
    other,
    switchLocale: () => {
      const query = typeof window !== "undefined" ? window.location.search : ""
      // Signed in on the API: the choice is also saved on the account (D30). The address and the language cookie already
      // remember it in this browser, so a failed save is ignored.
      if (mode === "api") void api.put("/api/me/language", { language: other }).catch(() => {})
      router.replace(`${pathname}${query}`, { locale: other })
    },
  }
}

/** Current module + translated labels for nav surfaces. */
export function useNav() {
  const pathname = usePathname()
  const t = useTranslations("shell")
  const current = activeModule(pathname)
  const label = (m: ModuleDef, short = false) => t(`nav.${(short && m.shortLabelKey) || m.labelKey}` as "nav.dashboard")
  const tabLabel = (m: ModuleDef, key: string) => t(`tabs.${m.id}.${key}` as "tabs.patients.list")
  /** Settings pages (not a branch module): the sidebar / rail footer item and the mobile More slot show as active. */
  const inSettings = pathname === "/settings" || pathname.startsWith("/settings/")
  /** Help & support pages (not a branch module, can't be turned off): the sidebar footer item and More show as active. */
  const inHelp = pathname === "/help" || pathname.startsWith("/help/")
  return { pathname, current, label, tabLabel, t, inSettings, inHelp }
}

export const isRtl = (locale: string) => locale === "ar"
