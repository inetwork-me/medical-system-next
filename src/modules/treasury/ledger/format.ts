import { dateFormatter } from "@/i18n/dates"
import type { Bi } from "@/lib/mock/bi"
import { TODAY } from "../data"
import { accountName, accountOf } from "./accounts"

/* v15.1 · Ledger text shared by the screen, the printed PDF, Excel and CSV. Latin digits everywhere. */

const EN2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
/** "4,740.00" — 2 decimals, Latin digits, no currency (the ledger says "amounts in SAR" once). */
export const amount2 = (n: number) => EN2.format(Math.abs(n) < 0.005 ? 0 : n)
/** Balance with its side: "12,400.00 Dr" / «12,400.00 مدين». Signed: debit +, credit −. */
export const sideOf = (signed: number): "dr" | "cr" => (signed >= 0 ? "dr" : "cr")
export const sideText = (signed: number, ar: boolean) => (sideOf(signed) === "dr" ? (ar ? "مدين" : "Dr") : ar ? "دائن" : "Cr")
export const balanceText = (signed: number, ar: boolean) => `${amount2(Math.abs(signed))} ${sideText(signed, ar)}`

/** First and last day of an accounting period ("2026-11" → 2026-11-01 … 2026-11-30). */
export function periodBounds(period: string) {
  const [y, m] = period.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${period}-01`, to: `${period}-${String(last).padStart(2, "0")}`, last }
}

/**
 * Accounting periods are Gregorian months — the official fiscal and ZATCA period, the same allowed exception as the MOH
 * monthly return — so the period's name stays Gregorian ("Nov 2026" / «نوفمبر 2026»). Every date still shows Hijri first,
 * and the period's Hijri span is computed from its ISO dates (never hard-coded).
 */
export function periodText(period: string, locale: string) {
  const f = dateFormatter(locale)
  const { from, to, last } = periodBounds(period)
  const ar = locale === "ar"
  const month = f.g.monthYear(from) // allowed exception: the Gregorian fiscal month
  const monthLong = f.g.monthLong(from)
  const gMonth = f.g.monthName(from)
  return {
    /** "Nov 2026" / «نوفمبر 2026» */
    month,
    monthLong,
    /** "1–30 Nov 2026" / «1–30 نوفمبر 2026» */
    gSpan: `1–${last} ${month}`,
    /** "1–30 Nov" / «1–30 نوفمبر» */
    gSpanShort: `1–${last} ${ar ? gMonth : f.g.month(from)}`,
    last,
    gMonth: ar ? gMonth : f.g.month(from),
    /** "21 Jumada I – 20 Jumada II 1448" (always Hijri). */
    hSpan: f.h.range(from, to),
    from,
    to,
  }
}

/** The month before today's: the ledger opens on the last full month. */
export function defaultPeriod() {
  const [y, m] = TODAY.split("-").map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`
}

/** "1101 · Cash – Main treasury" (EN) / «النقدية – الخزينة الرئيسية · 1101» (AR: the code goes last). */
export function accountLine(code: string, locale: string, short = false) {
  const name = accountName(code, locale, short)
  return locale === "ar" ? `${name} · ${code}` : `${code} · ${name}`
}
/** "1101 Cash – Main treasury" (EN) / «النقدية – الخزينة الرئيسية 1101» (AR). */
export function accountTitle(code: string, locale: string, short = false) {
  const name = accountName(code, locale, short)
  return locale === "ar" ? `${name} ${code}` : `${code} ${name}`
}
export const accountKind = (code: string): Bi => accountOf(code)?.kind ?? { en: "", ar: "" }

/** Hijri and Gregorian dd/mm/yyyy (the printed columns; always both, Hijri first). */
export function bothNumeric(iso: string, locale = "en") {
  const f = dateFormatter(locale)
  return { h: f.h.numeric(iso), g: f.g.numeric(iso) }
}
