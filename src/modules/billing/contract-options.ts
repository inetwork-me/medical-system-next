import type { Bi } from "@/lib/mock/bi"
import type { InsurerClass } from "./data"
import type { Employment } from "./staff-terms"

/* The choices the New contract form offers; the API knows them by `key`. */

const bi = (en: string, ar: string): Bi => ({ en, ar })

export const PREAUTH_RULES: { key: string; label: Bi; above?: number; imaging?: boolean; dental?: boolean }[] = [
  { key: "over500-dental", label: bi("Over SAR 500 · all dental", "فوق 500 ر.س · وكل الأسنان"), above: 500, dental: true },
  { key: "over1000-imaging", label: bi("Over SAR 1,000 · all imaging", "فوق 1,000 ر.س · وكل الأشعة"), above: 1000, imaging: true },
  { key: "over1000", label: bi("Over SAR 1,000", "فوق 1,000 ر.س"), above: 1000 },
]
export const CLASS_OPTIONS: { key: string; label: Bi; classes: InsurerClass[] }[] = [
  { key: "all", label: bi("All classes", "كل الفئات"), classes: ["VIP", "A", "B", "C"] },
  { key: "abc", label: bi("Classes A, B and C", "الفئات A و B و C"), classes: ["A", "B", "C"] },
  { key: "bc", label: bi("Classes B and C", "الفئتين B و C"), classes: ["B", "C"] },
]
export const PRICING_OPTIONS: { key: string; label: Bi }[] = [
  { key: "less10", label: bi("Their price list less 10%", "قائمة أسعارهم ناقص 10%") },
  { key: "less15", label: bi("Their price list less 15%", "قائمة أسعارهم ناقص 15%") },
  { key: "fixed", label: bi("Fixed price list", "قائمة أسعار ثابتة") },
  { key: "monthly", label: bi("Monthly fee", "رسوم شهرية") },
]
/** What a staff contract is, inside a line ("Staff · employment"). */
export const EMPLOYMENT_DETAIL: Record<Employment, Bi> = {
  full: bi("employment", "عقد عمل"),
  part: bi("part-time employment", "دوام جزئي"),
  locum: bi("locum", "تعاقد مؤقت"),
}
