"use client"

import { useLocale } from "next-intl"

import { calendarPrefs, gYmd, hYmd, hijriMonthName, mainCalendar, riyadhDayOf, showSecond, type MainCalendar } from "@/lib/calendar"

/**
 * The one date formatter for the app. Dates show in the main calendar from Settings › Dates, numbers and language
 * (v13.5: Hijri · Umm al-Qura by default, Gregorian as the second). Day-first in English ("8 Jumada II 1448" /
 * "15 Nov 2026", like en-GB) and Arabic month names in Arabic, always Latin digits and the Riyadh time zone.
 * Inputs stay ISO Gregorian strings or Dates; only the text changes. `dates.g` is always Gregorian, for the places the
 * outside world reads in Gregorian (chart buckets by Gregorian month, the month grids of the appointment calendar).
 */
const TAG = (locale: string) => (locale === "ar" ? "ar" : "en-GB")
const BASE: Intl.DateTimeFormatOptions = { numberingSystem: "latn", calendar: "gregory", timeZone: "Asia/Riyadh" }

/** "2026-11-15" → Date at noon UTC (safe in every time zone). A moment with a zone gives its day in Riyadh. */
export const parseDay = (iso: string) => new Date(`${riyadhDayOf(iso)}T12:00:00Z`)

const pad = (n: number) => String(n).padStart(2, "0")

function gregorianFormatter(locale: string) {
  const make = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(TAG(locale), { ...BASE, ...o })
  // en-GB abbreviates September as "Sept"; the design uses three letters everywhere.
  const fix = (s: string) => (locale === "ar" ? s : s.replace(/\bSept\b/g, "Sep"))
  const fmt = (o: Intl.DateTimeFormatOptions) => {
    const f = make(o)
    return { format: (d: Date) => fix(f.format(d)), formatRange: (a: Date, b: Date) => fix(f.formatRange(a, b)) }
  }
  const toDate = (d: Date | string) => (typeof d === "string" ? parseDay(d) : d)
  return {
    /** 02 Nov 2026 (design: two-digit day) */
    short: (d: Date | string) => fmt({ day: "2-digit", month: "short", year: "numeric" }).format(toDate(d)),
    /** 04/07/1988 — date fields (DS date picker value), same in both languages */
    numeric: (d: Date | string) => {
      const x = toDate(d)
      return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`
    },
    /** 15 November 2026 */
    long: (d: Date | string) => fmt({ day: "2-digit", month: "long", year: "numeric" }).format(toDate(d)),
    /** 15 Nov */
    dayMonth: (d: Date | string) => fmt({ day: "numeric", month: "short" }).format(toDate(d)),
    /** Wednesday, 18 November */
    weekday: (d: Date | string) => fmt({ weekday: "long", day: "numeric", month: "long" }).format(toDate(d)),
    /** Monday, 16 November 2026 */
    full: (d: Date | string) => fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(toDate(d)),
    /**
     * 15 – 19 Nov 2026 (AR: 15–19 نوفمبر 2026). Built by hand: Intl formatRange separators differ between the
     * server's and the browser's ICU, which breaks hydration.
     */
    dayRange: (a: Date | string, b: Date | string) => {
      const x = toDate(a)
      const y = toDate(b)
      const month = (d: Date) => fmt(locale === "ar" ? { month: "long", year: "numeric" } : { month: "short", year: "numeric" }).format(d)
      const sep = locale === "ar" ? "–" : " – "
      if (x.getUTCFullYear() === y.getUTCFullYear() && x.getUTCMonth() === y.getUTCMonth()) return `${x.getUTCDate()}${sep}${y.getUTCDate()} ${month(y)}`
      const dm = (d: Date) => fmt({ day: "numeric", month: locale === "ar" ? "long" : "short" }).format(d)
      return `${dm(x)}${sep}${dm(y)} ${y.getUTCFullYear()}`
    },
    /** Monday */
    weekdayLong: (d: Date | string) => fmt({ weekday: "long" }).format(toDate(d)),
    /** Mon (week strips, column heads) */
    weekdayShort: (d: Date | string) => fmt({ weekday: "short" }).format(toDate(d)),
    /** 1 – 15 Nov 2026 */
    range: (a: Date | string, b: Date | string) => fmt({ day: "numeric", month: "short", year: "numeric" }).formatRange(toDate(a), toDate(b)),
    /** Jan 2024 */
    monthYear: (d: Date | string) => fmt({ month: "short", year: "numeric" }).format(toDate(d)),
    /** November 2026 */
    monthLong: (d: Date | string) => fmt({ month: "long", year: "numeric" }).format(toDate(d)),
    /** Nov (chart axes) */
    month: (d: Date | string) => fmt({ month: "short" }).format(toDate(d)),
    /** "November" / "نوفمبر". */
    monthName: (d: Date | string) => fmt({ month: "long" }).format(toDate(d)),
    /** "2026" (the year in this calendar). */
    year: (d: Date | string) => String(gYmd(d).y),
  }
}

type Fmt = ReturnType<typeof gregorianFormatter>

/** Hijri (Umm al-Qura) text with the same shape; days outside the table (before 1900 / after 2077) fall back to Gregorian. */
function hijriFormatter(locale: string, g: Fmt): Fmt {
  const ar = locale === "ar"
  const name = (m: number) => hijriMonthName(m, locale)
  const h = <T,>(d: Date | string, f: (x: { y: number; m: number; d: number }) => T, fallback: () => T) => {
    const x = hYmd(d)
    return x ? f(x) : fallback()
  }
  const sep = ar ? "–" : " – "
  const span = (a: Date | string, b: Date | string, fb: () => string) => {
    const x = hYmd(a)
    const y = hYmd(b)
    if (!x || !y) return fb()
    if (x.y === y.y && x.m === y.m) return `${x.d}${sep}${y.d} ${name(y.m)} ${y.y}`
    if (x.y === y.y) return `${x.d} ${name(x.m)} – ${y.d} ${name(y.m)} ${y.y}`
    return `${x.d} ${name(x.m)} ${x.y} – ${y.d} ${name(y.m)} ${y.y}`
  }
  return {
    short: (d) => h(d, (x) => `${x.d} ${name(x.m)} ${x.y}`, () => g.short(d)),
    numeric: (d) => h(d, (x) => `${pad(x.d)}/${pad(x.m)}/${x.y}`, () => g.numeric(d)),
    long: (d) => h(d, (x) => `${x.d} ${name(x.m)} ${x.y}`, () => g.long(d)),
    dayMonth: (d) => h(d, (x) => `${x.d} ${name(x.m)}`, () => g.dayMonth(d)),
    weekday: (d) => h(d, (x) => `${g.weekdayLong(d)}${ar ? "،" : ""} ${x.d} ${name(x.m)}`, () => g.weekday(d)),
    full: (d) => h(d, (x) => `${g.weekdayLong(d)}${ar ? "،" : ""} ${x.d} ${name(x.m)} ${x.y}`, () => g.full(d)),
    dayRange: (a, b) => span(a, b, () => g.dayRange(a, b)),
    weekdayShort: g.weekdayShort,
    weekdayLong: g.weekdayLong,
    range: (a, b) => span(a, b, () => g.range(a, b)),
    monthYear: (d) => h(d, (x) => `${name(x.m)} ${x.y}`, () => g.monthYear(d)),
    monthLong: (d) => h(d, (x) => `${name(x.m)} ${x.y}`, () => g.monthLong(d)),
    month: (d) => h(d, (x) => name(x.m), () => g.month(d)),
    monthName: (d) => h(d, (x) => name(x.m), () => g.monthName(d)),
    year: (d) => h(d, (x) => String(x.y), () => g.year(d)),
  }
}

export function dateFormatter(locale: string, calendar: MainCalendar = mainCalendar()) {
  const g = gregorianFormatter(locale)
  const hj = hijriFormatter(locale, g)
  const main = calendar === "hijri" ? hj : g
  const other = calendar === "hijri" ? g : hj
  const otherCal: MainCalendar = calendar === "hijri" ? "gregory" : "hijri"
  const era = (cal: MainCalendar) => (cal === "hijri" ? (locale === "ar" ? " هـ" : " AH") : "")
  return {
    ...main,
    calendar,
    /** Always Gregorian (chart buckets by Gregorian month, Gregorian month grids). */
    g,
    /** Always Hijri. */
    h: hj,
    /** The other calendar's day range without its year: "16–22 Nov" (main Hijri) / "6–12 Jumada II". */
    otherDayRange: (a: Date | string, b: Date | string) => other.dayRange(a, b).replace(/\s\d{4}$/, ""),
    /** The other calendar, short: "18 Nov" (main Hijri) / "8 Jumada II" (main Gregorian). */
    otherDayMonth: (d: Date | string) => other.dayMonth(d),
    /** The other calendar with its year: "18 Nov 2026" / "8 Jumada II 1448 AH". */
    otherDate: (d: Date | string) => `${other.dayMonth(d)} ${other.year(d)}${era(otherCal)}`,
    /**
     * A date on a document (invoice, statement, contract, prescription, lab report): the main date and, when Settings says
     * so, the other calendar after it — «8 جمادى الآخرة 1448 هـ · 18 نوفمبر 2026».
     */
    doc: (d: Date | string) => {
      const both = showSecond("documents")
      const first = `${main.dayMonth(d)} ${main.year(d)}${both ? era(calendar) : ""}`
      return both ? `${first} · ${other.dayMonth(d)} ${other.year(d)}${era(otherCal)}` : first
    },
    /** The other calendar as a muted hint on screens; null unless Settings shows it everywhere. */
    screenHint: (d: Date | string) => (showSecond("screens") ? other.dayMonth(d) : null),
    /** Does Settings show the other calendar anywhere (date fields carry it as a muted hint unless it's off)? */
    hasSecond: () => calendarPrefs().second !== "off",
  }
}

export type Dates = ReturnType<typeof dateFormatter>

export function useDates() {
  return dateFormatter(useLocale())
}

/**
 * The shared date for documents and text (v13.5.1): "8 Jumada II 1448" in the main calendar; with `withSecond`, the other
 * calendar follows on documents unless Settings turns it off — "8 Jumada II 1448 AH · 18 Nov 2026" /
 * «8 جمادى الآخرة 1448 هـ · 18 نوفمبر 2026». Every document generator (preview, print, PDF) uses this, never a hand-built string.
 */
export function formatDate(d: Date | string, locale: string, opts: { withSecond?: boolean } = {}) {
  const f = dateFormatter(locale)
  return opts.withSecond ? f.doc(d) : `${f.dayMonth(d)} ${f.year(d)}`
}
