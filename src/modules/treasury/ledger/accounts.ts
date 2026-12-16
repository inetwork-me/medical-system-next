import type { Bi } from "@/lib/mock/bi"

/*
 * v15.1 · General ledger «دفتر الأستاذ» — the chart of accounts, cost centres and the people the ledger prints.
 * A simple 4-digit chart in the usual Saudi layout (1 assets · 2 liabilities · 3 equity · 4 revenue · 5 expenses).
 * Editing the chart is admin-only and out of scope for now.
 */

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense"
export type Side = "debit" | "credit"
export type Account = {
  code: string
  nameEn: string
  nameAr: string
  /** Short name for chips and entry lines ("Cash – Main" / «النقدية – الرئيسية»). */
  shortEn?: string
  shortAr?: string
  type: AccountType
  /** The printed "Account type" line («أصول متداولة · نقدية»). */
  kind: Bi
  parent?: string
  normalSide: Side
  /** Leaf accounts only take postings. */
  isPosting: boolean
  active: boolean
}

const b = (en: string, ar: string): Bi => ({ en, ar })
const CASH = b("Current assets · Cash", "أصول متداولة · نقدية")
const BANK = b("Current assets · Bank", "أصول متداولة · بنوك")
const RECEIVABLE = b("Current assets · Receivables", "أصول متداولة · مدينون")
const CURRENT = b("Current assets", "أصول متداولة")
const LIAB = b("Current liabilities", "خصوم متداولة")
const EQUITY = b("Equity", "حقوق الملكية")
const REVENUE = b("Revenue", "الإيرادات")
const EXPENSE = b("Expenses", "المصروفات")

const A = (code: string, en: string, ar: string, type: AccountType, kind: Bi, short?: [string, string], normalSide?: Side): Account => ({
  code,
  nameEn: en,
  nameAr: ar,
  shortEn: short?.[0],
  shortAr: short?.[1],
  type,
  kind,
  parent: code.slice(0, 2) + "00",
  normalSide: normalSide ?? (type === "asset" || type === "expense" ? "debit" : "credit"),
  isPosting: true,
  active: true,
})

export const ACCOUNTS: Account[] = [
  A("1101", "Cash – Main treasury", "النقدية – الخزينة الرئيسية", "asset", CASH, ["Cash – Main", "النقدية – الرئيسية"]),
  A("1102", "Cash – Counters", "النقدية – الكاونترات", "asset", CASH),
  A("1111", "Al Rajhi Bank", "بنك الراجحي", "asset", BANK),
  A("1112", "Card settlements (mada / cards)", "تسويات الشبكة (مدى والبطاقات)", "asset", BANK, ["Card settlements", "تسويات الشبكة"]),
  A("1121", "Patients owe us", "مستحقات المرضى", "asset", RECEIVABLE),
  A("1122", "Insurers owe us", "مستحقات التأمين", "asset", RECEIVABLE),
  A("1131", "Staff custody", "عهد الموظفين", "asset", CURRENT),
  A("1141", "VAT to reclaim", "ضريبة مدخلات نستردها", "asset", CURRENT),
  A("1151", "Pharmacy stock", "مخزون الصيدلية", "asset", CURRENT),
  A("2101", "Suppliers", "الموردين", "liability", LIAB),
  A("2201", "VAT payable", "ضريبة القيمة المضافة المستحقة", "liability", LIAB, ["VAT payable", "ضريبة مستحقة"]),
  A("3101", "Capital", "رأس المال", "equity", EQUITY),
  A("4101", "Clinic revenue", "إيرادات العيادات", "revenue", REVENUE),
  A("4201", "Pharmacy sales", "مبيعات الصيدلية", "revenue", REVENUE),
  // Contra revenue: it reduces revenue, so it carries a debit balance.
  A("4301", "Discounts given", "الخصومات الممنوحة", "revenue", REVENUE, undefined, "debit"),
  A("5101", "Salaries", "الرواتب", "expense", EXPENSE),
  A("5104", "Lab supplies", "مستلزمات المختبر", "expense", EXPENSE),
  A("5105", "Cleaning and admin supplies", "مستلزمات النظافة والإدارة", "expense", EXPENSE, ["Cleaning and admin", "النظافة والإدارة"]),
  A("5201", "Cost of medicines sold", "تكلفة الأدوية المباعة", "expense", EXPENSE, ["Cost of medicines", "تكلفة الأدوية"]),
  A("5301", "Cash over / short", "زيادة وعجز الصندوق", "expense", EXPENSE),
]

export const accountOf = (code: string) => ACCOUNTS.find((a) => a.code === code)
/** The five accounts the Ledger tab puts on chips (Figma); every other account is in the search. */
export const CHIP_ACCOUNTS = ["1101", "1102", "1111", "1122", "4101"]
/** Cash accounts compare their closing balance with the last accepted cash count. */
export const CASH_ACCOUNTS = ["1101", "1102"]

/** Account name in a language; `short` gives the chip / line name where there is one. */
export function accountName(code: string, locale: string, short = false) {
  const a = accountOf(code)
  if (!a) return code
  if (locale === "ar") return (short && a.shortAr) || a.nameAr
  return (short && a.shortEn) || a.nameEn
}

/* ------------------------------------------------------------------ cost centres */

export type CostCentre = "c1" | "c2" | "pharmacy" | "lab" | "treasury" | "billing" | "home" | "admin" | "clinics"
export const COST_CENTRES: Record<CostCentre, Bi> = {
  c1: b("Counter 1", "كاونتر 1"),
  c2: b("Counter 2", "كاونتر 2"),
  pharmacy: b("Pharmacy", "الصيدلية"),
  lab: b("Lab", "المختبر"),
  treasury: b("Treasury", "الخزينة"),
  billing: b("Billing", "الفواتير"),
  home: b("Home visits", "الزيارات المنزلية"),
  admin: b("Admin", "الإدارة"),
  clinics: b("Clinics", "العيادات"),
}

/* ------------------------------------------------------------------ people on the ledger */

/**
 * Who posted, approved or signs. Treasury people keep their Treasury ids; the accountant, finance manager and general
 * manager are the ledger's signers (Figma · Printed A4). The app has no accountant or general-manager role in Settings yet,
 * so their names live here until those roles exist.
 */
export const LEDGER_PEOPLE: Record<string, { name: Bi; role?: Bi }> = {
  abdullah: { name: b("Abdullah Al-Qahtani", "عبدالله القحطاني"), role: b("treasurer", "أمين الخزينة") },
  noura: { name: b("Noura Al-Harbi", "نورة الحربي") },
  faisal: { name: b("Faisal Al-Shehri", "فيصل الشهري") },
  lama: { name: b("Lama Al-Otaibi", "لمى العتيبي") },
  reem: { name: b("Reem Al-Mutairi", "ريم المطيري") },
  nasser: { name: b("Nasser Al-Dossary", "ناصر الدوسري") },
  majed: { name: b("Majed Al-Shammari", "ماجد الشمري") },
  nawaf: { name: b("Nawaf Al-Mutlaq", "نواف المطلق"), role: b("accountant", "محاسب") },
  sultan: { name: b("Sultan Al-Otaibi", "سلطان العتيبي"), role: b("finance manager", "المدير المالي") },
  gm: { name: b("Faisal Al-Rasheed", "فيصل الرشيد"), role: b("general manager", "المدير العام") },
  system: { name: b("System", "النظام") },
}

/** The printed signature boxes: Prepared by (the exporter) · Reviewed by (finance manager) · Approved by (general manager). */
export const SIGNERS = { reviewedBy: "sultan", approvedBy: "gm" }
