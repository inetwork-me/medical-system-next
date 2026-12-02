"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { bi, type Bi } from "@/lib/mock/bi"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { formatMoney, num, type MoneyOpts } from "@/modules/billing/money"
import { PEOPLE, TODAY, TREASURIES, person, treasury, type PersonId, type ShiftStatus, type TreasuryId } from "./data"
import { sessionStore } from "./kit"

/* Shared Treasury atoms (Figma file 5 · Treasury). Cards, tiles, tables and rows are the Stock / Sales atoms. */

export { Card, CellCode, IconTile, KvRows, Latin, MiniStat, MobileList, MobileRow, Note, StatGrid, Table, TD, TH, ltr } from "@/modules/stock/parts"
export { Bar, Chip, CodeLine, Initials, downloadCsv, useExported } from "@/modules/sales/parts"
export { num }

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const DAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]

/** Bilingual helpers for the current locale: names, treasuries, money and dates as the design prints them. */
export function useTreasuryText() {
  const locale = useLocale()
  const ar = locale === "ar"
  const b = (v: Bi) => bi(v, locale)
  const months = ar ? MONTHS_AR : MONTHS_EN
  const parse = (iso: string) => new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z"))
  /** "2 Dec" / "14 Mar 2027". */
  const date = (iso: string) => {
    const d = parse(iso)
    const y = d.getUTCFullYear()
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]}${y !== Number(TODAY.slice(0, 4)) ? ` ${y}` : ""}`
  }
  const money = (n: number, opts?: MoneyOpts) => formatMoney(n, locale, opts)
  const withSign = (sign: string, abs: number, opts: MoneyOpts) => (ar ? `⁦${sign}${formatMoney(abs, "en", opts).replace("SAR ", "")}⁩ ر.س` : `${sign}${money(abs, opts)}`)
  return {
    ar,
    locale,
    b,
    money,
    /**
     * "−SAR 180" / "+SAR 20" / "−180 ر.س" (a true minus, as the design prints differences). In Arabic the sign and number
     * sit in an LTR isolate, so the minus stays in front of the digits instead of drifting after them.
     */
    signed: (n: number, opts: MoneyOpts = { whole: true }) => (n === 0 ? money(0, opts) : withSign(n < 0 ? "−" : "+", Math.abs(n), opts)),
    /** "−SAR 250" for money going out. */
    minus: (n: number, opts: MoneyOpts = { whole: true }) => withSign("−", Math.abs(n), opts),
    name: (id: PersonId) => b(person(id).name),
    first: (id: PersonId) => b(person(id).first),
    /** For Arabic verbs that agree with the person ("حصّلتها" / "حصّلها"). */
    fem: (id: PersonId) => (person(id).f ? "f" : "m"),
    treasury: (id: TreasuryId) => b(treasury(id).name),
    treasuryShort: (id: TreasuryId) => b(treasury(id).short),
    treasuryFull: (id: TreasuryId) => b(treasury(id).full),
    date,
    /** "Wed 2 Dec". */
    weekday: (iso: string) => `${(ar ? DAYS_AR : DAYS_EN)[parse(iso).getUTCDay()]} ${date(iso)}`,
    /** "1:00 pm" / "1:00 م" from "13:00". */
    time12: (hm: string) => {
      const [h, m] = hm.split(":").map(Number)
      const pm = h >= 12
      const h12 = h % 12 || 12
      return `${h12}:${String(m).padStart(2, "0")} ${ar ? (pm ? "م" : "ص") : pm ? "pm" : "am"}`
    },
  }
}
export const PEOPLE_LIST = PEOPLE

/* ------------------------------------------------------------------ badges */

const SHIFT_TONE: Record<ShiftStatus, StatusTone> = { open: "success", handedOver: "warning", accepted: "neutral", returned: "destructive" }
export function ShiftStatusBadge({ status, className }: { status: ShiftStatus; className?: string }) {
  const t = useTranslations("treasury.shiftStatus")
  return <StatusBadge tone={SHIFT_TONE[status]} className={className}>{t(status)}</StatusBadge>
}

/** Difference badge: "Matches" (neutral), "−SAR 180" short (destructive), "+SAR 20" over (warning); "—" not counted. */
export function DiffBadge({ diff, className }: { diff: number | undefined; className?: string }) {
  const t = useTranslations("treasury")
  const { signed } = useTreasuryText()
  if (diff === undefined) return <span className="text-sm text-muted-foreground">—</span>
  if (diff === 0) return <StatusBadge tone="success" className={className}>{t("matches")}</StatusBadge>
  return (
    <StatusBadge tone={diff < 0 ? "destructive" : "warning"} className={className}>
      <bdi>{signed(diff)}</bdi>
    </StatusBadge>
  )
}

/* ------------------------------------------------------------------ toolbar: treasury picker + date */

export type PickerValue = "all" | TreasuryId
const pickerStore = sessionStore<{ v: PickerValue }>("ms.treasury.picker", { v: "all" })
/** The treasury picker's choice, shared by every Treasury tab (a cashier's is locked to their own treasury). */
export const usePicker = () => pickerStore.useSlice((s) => s.v)
export const setPicker = (v: PickerValue) => pickerStore.commit({ v })
export const inPicker = (v: PickerValue, t: TreasuryId) => v === "all" || v === t

/** Toolbar (every tab): All treasuries · Main · Olaya · Counter 1 · Counter 2 · Pharmacy, then "Today · Wed 2 Dec". */
export function Toolbar({ className }: { className?: string }) {
  const t = useTranslations("treasury")
  const { b, weekday } = useTreasuryText()
  const v = usePicker()
  const options = [{ value: "all" as PickerValue, label: t("allTreasuries") }, ...TREASURIES.map((x) => ({ value: x.id as PickerValue, label: b(x.short) }))]
  return (
    <div className={cn("flex flex-col gap-3 md:flex-row md:items-center", className)}>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <Segmented size="sm" value={v} onValueChange={setPicker} options={options} aria-label={t("pickerLabel")} className="w-max" />
      </div>
      <span className="hidden flex-1 md:block" />
      <span className="inline-flex h-9 w-fit items-center gap-2 rounded-md border bg-card px-3 text-sm text-foreground">
        <Icon name="calendar" size={18} />
        {t("today", { day: weekday(TODAY) })}
      </span>
    </div>
  )
}
