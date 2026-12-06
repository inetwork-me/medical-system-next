import { HIJRI_MONTHS, toHijri, ymdOf, type Ymd } from "./hijri"

/**
 * v13.5 · The main calendar for display and input. Hijri (Umm al-Qura) is the default; Gregorian is the second calendar,
 * shown next to the main date on documents (or everywhere / nowhere, per Settings › Dates, numbers and language).
 * Stored values never change: data, APIs and URLs keep ISO Gregorian dates, and date math stays Gregorian.
 *
 * The app gate (components/shell/permissions.tsx) sets the saved choice here before the app renders, the same way the
 * formats and org gates work; the server render and the first client render use the default, so hydration matches.
 */
export type MainCalendar = "hijri" | "gregory"
export type SecondDate = "documents" | "everywhere" | "off"
export type CalendarPrefs = { calendar: MainCalendar; second: SecondDate }

export const CALENDAR_DEFAULT: CalendarPrefs = { calendar: "hijri", second: "documents" }

let gate: CalendarPrefs = CALENDAR_DEFAULT
export function setCalendarGate(p?: Partial<CalendarPrefs> | null) {
  gate = { ...CALENDAR_DEFAULT, ...(p ?? {}) }
}
export const calendarPrefs = () => gate
export const mainCalendar = () => gate.calendar
/** Is the other calendar shown next to the main date in this place? */
export const showSecond = (place: "documents" | "screens") => gate.second === "everywhere" || (place === "documents" && gate.second === "documents")

/** Hijri month names as the design prints them ("Jumada II 1448" / «جمادى الآخرة 1448»). */
export const HIJRI_MONTH_NAMES = {
  en: ["Muharram", "Safar", "Rabi I", "Rabi II", "Jumada I", "Jumada II", "Rajab", "Shaban", "Ramadan", "Shawwal", "Dhu al-Qadah", "Dhu al-Hijjah"],
  ar: HIJRI_MONTHS.ar,
}
export const hijriMonthName = (m: number, locale: string) => HIJRI_MONTH_NAMES[locale === "ar" ? "ar" : "en"][m - 1]

const RIYADH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" })
/** The Gregorian day (in Riyadh) of a Date or an ISO string ("2026-11-18" / "2026-11-18T09:14"). */
export const gYmd = (d: Date | string): Ymd => (typeof d === "string" ? ymdOf(d.slice(0, 10)) : ymdOf(RIYADH.format(d)))
/** The Hijri day of a Date or ISO string; null outside the Umm al-Qura table (1900–2077). */
export const hYmd = (d: Date | string): Ymd | null => toHijri(gYmd(d))
