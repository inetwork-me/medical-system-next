"use client"

import * as React from "react"
import { useLocale } from "next-intl"

import { useDates } from "@/i18n/dates"
import { ApiError, type ApiSalesLookups } from "@/lib/api"
import { ModuleTabsNav, PageContainer, PageHeader } from "@/components/shell/page"
import { useSessionUser } from "@/components/shell/session"
import { formatMoney, type MoneyOpts } from "@/modules/billing/money"

/* What every Sales page on the API shares: names, money and dates of the session, the frame and the codes of a refusal. */

type Named = { name_en: string; name_ar: string }

/** The words of the person's language for what the API sends, the branch of the session and amounts in SAR. */
export function useSalesLive() {
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const user = useSessionUser()
  return {
    ar,
    locale,
    dates,
    named: (x: Named) => (ar ? x.name_ar || x.name_en : x.name_en || x.name_ar),
    branch: ar ? user.branch.ar : user.branch.en,
    me: ar ? user.name.ar : user.name.en,
    money: (n: number, opts?: MoneyOpts) => formatMoney(n, locale, opts),
    /** "08:12" of an API time (Asia/Riyadh). */
    clock: (iso: string) => iso.slice(11, 16),
    /** "27 Jumada II 1448". */
    longDay: (iso: string) => `${dates.dayMonth(iso.slice(0, 10))} ${dates.year(iso.slice(0, 10))}`,
  }
}

/** The stable code of a refusal, also one the shared list of codes does not hold. */
export const codeOf = (e: unknown): string | null => (e instanceof ApiError ? (e.refused?.code ?? e.code) : null)

/** The Sales tabs with the numbers the API has, and the actions of the page. */
export function SalesFrameLive({ counts, actions, children }: { counts?: ApiSalesLookups["counts"]; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <PageContainer>
      <PageHeader mobileTabsFirst tabs={<ModuleTabsNav module="sales" counts={{ pharmacy: counts?.pharmacy || undefined, orders: counts?.orders || undefined }} />} actions={actions} />
      {children}
    </PageContainer>
  )
}
