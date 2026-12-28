"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import type { ApiTreasuryLedgerAccount, ApiTreasuryLedgerChart, ApiTreasuryLedgerEntry, ApiTreasuryLedgerRow } from "@/lib/api"
import { useDates } from "@/i18n/dates"

type Named = { name_en: string | null; name_ar: string | null }

/** The words of the live ledger: names from the hospital's own chart, people, and days in both calendars. */
export function useLedgerLiveText(chart: ApiTreasuryLedgerChart | null) {
  const ar = useLocale() === "ar"
  const locale = ar ? ("ar" as const) : ("en" as const)
  const t = useTranslations("treasury.ledger")
  const dates = useDates()
  const accounts = React.useMemo(() => new Map<string, ApiTreasuryLedgerAccount>((chart?.accounts ?? []).map((a) => [a.code, a])), [chart])
  const pick = (en: string | null, a: string | null) => (ar ? a || en : en) || "—"
  const account = (code: string, short = false) => {
    const a = accounts.get(code)
    if (!a) return ""
    return pick((short && a.short_en) || a.name_en, (short && a.short_ar) || a.name_ar)
  }
  const joined = (code: string, sep: string, short?: boolean) => {
    const name = account(code, short)
    if (!name) return code
    return ar ? `${name}${sep}${code}` : `${code}${sep}${name}`
  }
  /** A person, or the system when it posted a document by itself. */
  const who = (p: Named | null) => (p ? pick(p.name_en, p.name_ar) : t("live.system"))
  return {
    t,
    ar,
    locale,
    dates,
    who,
    account,
    /** "1101 · Cash – Main treasury" (EN) / «النقدية – الخزينة الرئيسية · 1101» (AR: the code goes last). */
    accountLine: (code: string, short?: boolean) => joined(code, " · ", short),
    /** "1101 Cash – Main treasury". */
    accountTitle: (code: string) => joined(code, " "),
    centre: (c: Named) => pick(c.name_en, c.name_ar),
    desc: (e: { description_en: string; description_ar: string }) => pick(e.description_en, e.description_ar),
    /** Who approved an entry, or who or what posted it. */
    poster: (e: ApiTreasuryLedgerEntry) => who(e.approved_by ?? e.by),
    /** "Auto · Abdullah Al-Qahtani", "Approved · …", "Confirmed · bank ref 88214", "Reverses JE-…". */
    caption: (e: ApiTreasuryLedgerRow) => {
      if (e.reversed_by) return t("caption.reversedBy", { id: e.reversed_by })
      if (e.reversal_of) return t("caption.reverses", { id: e.reversal_of })
      if (e.caption_en || e.caption_ar) return pick(e.caption_en, e.caption_ar)
      if (e.approved_by && (e.source === "voucher" || e.source === "manual")) return t("caption.approved", { name: who(e.approved_by) })
      return t("caption.auto", { name: who(e.by) })
    },
    /** "21 Jumada I 1448" (main calendar) with "1 Nov 2026" under it. */
    day: (iso: string) => ({ main: `${dates.dayMonth(iso)} ${dates.year(iso)}`, other: dates.otherDate(iso).replace(/ (AH|هـ)$/, "") }),
  }
}
