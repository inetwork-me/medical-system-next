"use client"

import { useLocale, useTranslations } from "next-intl"

import { bi } from "@/lib/mock/bi"
import { useAuthMode, useSessionUser } from "@/components/shell/session"

/** The hour of the day in Saudi Arabia (the clinic's clock), whatever the device's time zone. */
function riyadhHour() {
  const part = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Riyadh" }).formatToParts(new Date()).find((p) => p.type === "hour")
  return Number(part?.value ?? 0)
}

/**
 * "Good morning, {name}": the signed-in user's first name. On the API the words follow the time of day (D10); the sample build
 * keeps the design's fixed "Good morning".
 */
export function DashboardGreeting() {
  const t = useTranslations("dashboard")
  const locale = useLocale()
  const user = useSessionUser()
  const live = useAuthMode() === "api"
  const hour = riyadhHour()
  const key = !live ? "title" : hour < 12 ? "titleMorning" : hour < 17 ? "titleAfternoon" : "titleEvening"
  return (
    <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight text-foreground" suppressHydrationWarning>
      {t(key, { name: bi(user.shortName, locale) })}
    </h1>
  )
}
