import type { Formats } from "next-intl";

/**
 * Number/date rules (brief §5.2, DS sheet 07):
 * - Latin digits in both languages  → numberingSystem "latn" on every format
 * - Dates: show them with useDates() (i18n/dates), which follows the main calendar from Settings (v13.5: Hijri ·
 *   Umm al-Qura by default, Gregorian second). These named date formats are server-side and can't read that setting;
 *   they're kept for next-intl's types only — don't use them for dates people read.
 * Use these named formats: format.number(n, "integer"), t("x", {n}) with {n, number, integer}.
 */
const base = { numberingSystem: "latn" } as const;
const date = { ...base, timeZone: "Asia/Riyadh" } as const;

export const formats = {
  number: {
    integer: { ...base, maximumFractionDigits: 0 },
    decimal: { ...base, maximumFractionDigits: 1 },
    percent: { ...base, style: "percent", maximumFractionDigits: 1 },
    delta: { ...base, style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" },
    sar: { ...base, style: "currency", currency: "SAR", maximumFractionDigits: 2 },
  },
  dateTime: {
    short: { ...date, day: "numeric", month: "short", year: "numeric" }, // 12 Mar 2011 · 12 مارس 2011
    long: { ...date, day: "numeric", month: "long", year: "numeric" },
    dayMonth: { ...date, day: "numeric", month: "short" }, // 28 Oct · 28 أكتوبر
    time: { ...date, hour: "numeric", minute: "2-digit" },
    weekday: { ...date, weekday: "long", day: "numeric", month: "long" },
  },
} satisfies Formats;
