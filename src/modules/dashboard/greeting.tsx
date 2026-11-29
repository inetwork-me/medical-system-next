"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi } from "@/lib/mock/bi"
import { useSessionUser } from "@/components/shell/session"

/** "Good morning, {name}": the signed-in user's first name (the sample user in mock mode). */
export function DashboardGreeting() {
  const t = useTranslations("dashboard")
  const locale = useLocale()
  const user = useSessionUser()
  return <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight text-foreground">{t("title", { name: bi(user.shortName, locale) })}</h1>
}
