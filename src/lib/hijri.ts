import uq from "@umalqura/core"

/**
 * Hijri dates on the official Umm al-Qura table (@umalqura/core: the Saudi table, 1318–1500 AH = 30 Apr 1900 – 16 Nov
 * 2077). No arithmetic Hijri. The browser's Intl "islamic-umalqura" isn't used: its table differs before 1420 AH
 * (15 Mar 1979 = 16 Rabi al-Thani in Intl, 17 in the official table). Days are plain {y, m, d} in either calendar;
 * Gregorian ISO strings are "YYYY-MM-DD". Used by the shared birth date picker (design v9.1 · v9.2), which stores both.
 */
export type Ymd = { y: number; m: number; d: number }

export const isoOf = (g: Ymd) => `${g.y}-${String(g.m).padStart(2, "0")}-${String(g.d).padStart(2, "0")}`
/** The ISO day of a local date as the pickers give it (local midnight); toISOString would turn it into the UTC day, one early in Saudi Arabia. */
export const isoOfDate = (d: Date) => isoOf({ y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() })
export const ymdOf = (iso: string): Ymd => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number)
  return { y, m, d }
}

export const cmpYmd = (a: Ymd, b: Ymd) => a.y - b.y || a.m - b.m || a.d - b.d

/** The range the table covers. */
export const HIJRI_RANGE = {
  g: { from: { y: 1900, m: 4, d: 30 }, to: { y: 2077, m: 11, d: 16 } },
  h: { from: { y: 1318, m: 1, d: 1 }, to: { y: 1500, m: 12, d: 30 } },
}
export const inHijriRange = (g: Ymd) => cmpYmd(g, HIJRI_RANGE.g.from) >= 0 && cmpYmd(g, HIJRI_RANGE.g.to) <= 0

/** Gregorian → Hijri; null outside the table. Local noon keeps time zones out of it. */
export function toHijri(g: Ymd): Ymd | null {
  if (!inHijriRange(g)) return null
  const u = uq(new Date(g.y, g.m - 1, g.d, 12))
  return { y: u.hy, m: u.hm, d: u.hd }
}

/** Gregorian ISO → Hijri ISO ("" outside the table). */
export const hijriIsoOf = (iso: string) => {
  const h = iso ? toHijri(ymdOf(iso)) : null
  return h ? isoOf(h) : ""
}

/** Hijri → Gregorian; null when the day doesn't exist (30th of a 29-day month) or is outside the table. */
export function fromHijri(h: Ymd): Ymd | null {
  if (h.y < HIJRI_RANGE.h.from.y || h.y > HIJRI_RANGE.h.to.y || h.m < 1 || h.m > 12 || h.d < 1 || h.d > 30) return null
  try {
    // Noon, like toHijri: at midnight a daylight-saving change (Cairo, New York…) shifts the day back by one.
    const u = uq(h.y, h.m, h.d, 12)
    if (u.hy !== h.y || u.hm !== h.m || u.hd !== h.d) return null // rolled over into the next month
    const t = u.date
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() }
  } catch {
    return null
  }
}

/** Days in a Hijri month (29 or 30). */
export function hijriMonthLength(y: number, m: number) {
  try {
    return uq(y, m, 1, 12).daysInMonth
  } catch {
    return 30
  }
}

/** Days in a Gregorian month. */
export const monthLength = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Weekday (0 = Sunday) of a Gregorian day. */
export const weekdayOf = (g: Ymd) => new Date(Date.UTC(g.y, g.m - 1, g.d, 12)).getUTCDay()

export const HIJRI_MONTHS = {
  en: ["Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani", "Jumada al-Ula", "Jumada al-Akhirah", "Rajab", "Shaban", "Ramadan", "Shawwal", "Dhu al-Qadah", "Dhu al-Hijjah"],
  ar: ["محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"],
}
