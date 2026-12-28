"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, type ApiSalesLookups } from "@/lib/api"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useSessionUser } from "@/components/shell/session"
import { formatMoney, type MoneyOpts } from "@/modules/billing/money"
import { salesSessionTabs } from "./session-access"

/* What every Sales page on the API shares: names, money and dates of the session, the frame and the codes of a refusal. */

type Named = { name_en: string; name_ar: string }

const RIYADH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
/** "2026-12-27T08:12" in Riyadh of an API time, whatever its offset. */
const riyadh = (iso: string) => RIYADH.format(new Date(iso)).replace(", ", "T")

/** The words of the person's language for what the API sends, the branch of the session and amounts in SAR. */
export function useSalesLive() {
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const t = useTranslations("sales")
  const user = useSessionUser()
  return {
    ar,
    locale,
    dates,
    named: (x: Named) => (ar ? x.name_ar || x.name_en : x.name_en || x.name_ar),
    branch: ar ? user.branch.ar : user.branch.en,
    me: ar ? user.name.ar : user.name.en,
    money: (n: number, opts?: MoneyOpts) => formatMoney(n, locale, opts),
    /** "08:12" of an API time, in Riyadh. */
    clock: (iso: string) => riyadh(iso).slice(11),
    /** "Today 08:12" / "Yesterday" / "7 Nov", with the year when it is another one. */
    when: (iso: string) => {
      const at = riyadh(iso)
      const day = at.slice(0, 10)
      const today = riyadh(new Date().toISOString()).slice(0, 10)
      if (day === today) return t("todayAt", { time: at.slice(11) })
      if (Date.parse(today) - Date.parse(day) === 86_400_000) return t("yesterday")
      return `${dates.dayMonth(day)}${dates.year(day) === dates.year(today) ? "" : ` ${dates.year(day)}`}`
    },
    /** "27 Jumada II 1448". */
    longDay: (iso: string) => {
      const day = riyadh(iso).slice(0, 10)
      return `${dates.dayMonth(day)} ${dates.year(day)}`
    },
  }
}

/** The stable code of a refusal, also one the shared list of codes does not hold. */
export const codeOf = (e: unknown): string | null => (e instanceof ApiError ? (e.refused?.code ?? e.code) : null)

/** The Sales tabs with the numbers the API has, and the actions of the page. */
export function SalesFrameLive({ counts, actions, children }: { counts?: ApiSalesLookups["counts"]; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="sales" only={salesSessionTabs()} counts={{ pharmacy: counts?.pharmacy || undefined, orders: counts?.orders || undefined }} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
