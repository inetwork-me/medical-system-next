import type { Bi } from "@/lib/mock/bi"
import type { PersonId, TreasuryId } from "./data"

/**
 * Vouchers, deposits and custody (Figma file 5 · Treasury › Vouchers / Deposits / Custody, v12.0). Al Noor · Olaya on
 * Wed 2 Dec 2026. The KPIs are derived from these records, so they agree with the lists and with the Overview.
 */

const bi = (en: string, ar: string): Bi => ({ en, ar })

/* ------------------------------------------------------------------ staff who hold custody */

export type Staff = { id: PersonId; name: Bi; first: Bi; role: Bi; f?: boolean }
const S = (id: string, en: string, ar: string, role: [string, string], f?: boolean): Staff => ({ id, name: bi(en, ar), first: bi(en.split(" ")[0], ar.split(" ")[0]), role: bi(role[0], role[1]), f })
export const STAFF: Staff[] = [
  S("saad", "Saad Al-Otaibi", "سعد العتيبي", ["Driver", "سواق"]),
  S("hessa", "Hessa Al-Qahtani", "حصة القحطاني", ["Reception lead", "مشرفة الاستقبال"], true),
  S("rakan", "Rakan Al-Dosari", "راكان الدوسري", ["Lab supervisor", "مشرف المختبر"]),
  S("majed", "Majed Al-Shammari", "ماجد الشمري", ["Pharmacy", "الصيدلية"]),
  S("hind", "Hind Al-Zahrani", "هند الزهراني", ["Admin", "الإدارة"], true),
  S("fahad", "Fahad Al-Ghamdi", "فهد الغامدي", ["Driver", "سواق"]),
  // Home care (Appointments v13.0): cash they collect at a home visit is held as their custody until handed in.
  S("huda", "Huda Al-Qahtani", "هدى القحطاني", ["Home care nurse", "ممرضة الرعاية المنزلية"], true),
  S("bandar", "Bandar Al-Harbi", "بندر الحربي", ["Physiotherapist", "أخصائي علاج طبيعي"]),
]
export const staff = (id: PersonId) => STAFF.find((s) => s.id === id) ?? STAFF[0]

/* ------------------------------------------------------------------ vouchers */

export type VoucherType = "payment" | "receipt"
export type VoucherStatus = "toApprove" | "paid" | "done" | "rejected"
export type Voucher = {
  id: string
  type: VoucherType
  treasury: TreasuryId
  amount: number
  reason: Bi
  /** Paid to (payments) or where it came from (receipts). */
  party: Bi
  /** The sub-line under the reason: "Al Borg Diagnostics · invoice attached", "From the main treasury", "No receipt". */
  partyLine: Bi
  attachment?: string
  askedBy: PersonId
  /** ISO date and HH:MM. */
  day: string
  at: string
  status: VoucherStatus
  approvedBy?: PersonId
  rejectReason?: Bi
  note?: Bi
}
const today = "2026-12-02"
export const VOUCHERS: Voucher[] = [
  { id: "PV-2612-014", type: "payment", treasury: "main", amount: 2400, reason: bi("Lab reagents top-up", "تعبئة كواشف المختبر"), party: bi("Al Borg Diagnostics", "البرج للمختبرات"), partyLine: bi("Al Borg Diagnostics · invoice attached", "البرج للمختبرات · الفاتورة مرفقة"), attachment: "AB-55821.pdf", askedBy: "abdullah", day: today, at: "12:02", status: "toApprove" },
  { id: "PV-2612-013", type: "payment", treasury: "c1", amount: 1200, reason: bi("Courier for lab samples", "مندوب نقل العينات"), party: bi("SMSA", "سمسا"), partyLine: bi("SMSA · receipt attached", "سمسا · الإيصال مرفق"), attachment: "receipt-0412.pdf", askedBy: "noura", day: today, at: "11:40", status: "toApprove" },
  { id: "PV-2612-012", type: "payment", treasury: "main", amount: 1000, reason: bi("AC maintenance", "صيانة المكيفات"), party: bi("Cool Tech", "كول تك"), partyLine: bi("Cool Tech · quote attached", "كول تك · عرض السعر مرفق"), attachment: "quote-CT-118.pdf", askedBy: "abdullah", day: today, at: "10:15", status: "toApprove" },
  { id: "RV-2612-006", type: "receipt", treasury: "c1", amount: 500, reason: bi("Opening float · Counter 1", "فكّة افتتاح · كاونتر 1"), party: bi("Main treasury", "الخزينة الرئيسية"), partyLine: bi("From the main treasury", "من الخزينة الرئيسية"), askedBy: "abdullah", day: today, at: "07:30", status: "done" },
  { id: "PV-2612-011", type: "payment", treasury: "c2", amount: 250, reason: bi("Cleaning supplies", "مستلزمات تنظيف"), party: bi("Panda", "بنده"), partyLine: bi("Panda · receipt attached", "بنده · الإيصال مرفق"), attachment: "panda-77310.jpg", askedBy: "faisal", day: today, at: "09:50", status: "paid", approvedBy: "abdullah" },
  { id: "PV-2612-009", type: "payment", treasury: "main", amount: 900, reason: bi("Staff lunch", "غداء الموظفين"), party: bi("Al Romansiah", "الرومانسية"), partyLine: bi("No receipt", "بدون إيصال"), askedBy: "majed", day: "2026-11-30", at: "13:20", status: "rejected", approvedBy: "abdullah", rejectReason: bi("Attach a receipt and resend", "أرفق الإيصال وأعد الإرسال") },
  // Paid from the main treasury this morning (already in its paid-out: data.ts › SH-2612-028).
  { id: "PV-2612-010", type: "payment", treasury: "main", amount: 600, reason: bi("Water and tea", "موية وشاي"), party: bi("Nova Water", "مياه نوفا"), partyLine: bi("Nova Water · receipt attached", "مياه نوفا · الإيصال مرفق"), attachment: "nova-20931.jpg", askedBy: "hessa", day: today, at: "09:05", status: "paid", approvedBy: "abdullah" },
  { id: "PV-2612-008", type: "payment", treasury: "main", amount: 800, reason: bi("Printer paper", "ورق طابعة"), party: bi("Jarir Bookstore", "مكتبة جرير"), partyLine: bi("Jarir Bookstore · invoice attached", "مكتبة جرير · الفاتورة مرفقة"), attachment: "jarir-118204.pdf", askedBy: "hind", day: today, at: "08:20", status: "paid", approvedBy: "abdullah" },
  { id: "PV-2612-007", type: "payment", treasury: "main", amount: 500, reason: bi("Courier", "مندوب توصيل"), party: bi("Aramex", "أرامكس"), partyLine: bi("Aramex · receipt attached", "أرامكس · الإيصال مرفق"), attachment: "aramex-5512.pdf", askedBy: "abdullah", day: today, at: "07:50", status: "paid", approvedBy: "abdullah" },
]
/** Received today (Vouchers › KPI): floats and returns, 3 receipts. Only RV-2612-006 is a voucher this week; the other two
 * are the night shifts' returns counted by the main treasury. */
export const RECEIVED_TODAY = { amount: 6500, receipts: 3 }
export const NEXT_PV = 15
export const NEXT_RV = 7
/** Files staff uploaded recently (New voucher › Attachment). */
export const RECENT_FILES = ["receipt-0412.pdf", "AB-55821.pdf", "quote-CT-118.pdf"]

/* ------------------------------------------------------------------ bank accounts and deposits */

export type BankId = "rajhi" | "snb"
export type BankAccount = { id: BankId; name: Bi; short: Bi; iban: string; last4: string }
export const BANKS: BankAccount[] = [
  { id: "rajhi", name: bi("Al Rajhi · current", "الراجحي · جاري"), short: bi("Al Rajhi", "الراجحي"), iban: "SA03 8000 ···· 4410", last4: "4410" },
  { id: "snb", name: bi("SNB · current", "الأهلي · جاري"), short: bi("SNB", "الأهلي"), iban: "SA44 1000 ···· 2087", last4: "2087" },
]
export const bank = (id: BankId) => BANKS.find((b) => b.id === id)!

export type DepositStatus = "due" | "inTransit" | "confirmed"
export type Deposit = {
  id: string
  /** ISO date it was (or is to be) deposited. */
  day: string
  /** Due deposits: "by 1:00 pm". */
  dueBy?: string
  bank: BankId
  from: TreasuryId
  amount: number
  slipNo?: string
  slipPhoto?: string
  status: DepositStatus
  bankRef?: string
  /** In transit: picked up by the cash courier at… */
  courierAt?: string
  countedBy?: PersonId
  countedAt?: string
}
const D = (id: string, day: string, bk: BankId, amount: number, ref: string): Deposit => ({ id, day, bank: bk, from: "main", amount, slipNo: ref.slice(0, 3) + id.slice(-3) + "0", slipPhoto: "slip.jpg", status: "confirmed", bankRef: ref })
export const DEPOSITS: Deposit[] = [
  { id: "DP-2612-004", day: today, dueBy: "13:00", bank: "rajhi", from: "main", amount: 41200, status: "due", countedBy: "abdullah", countedAt: "12:30" },
  { id: "DP-2612-003", day: "2026-12-01", bank: "snb", from: "main", amount: 22300, slipNo: "2291187", slipPhoto: "slip.jpg", status: "inTransit", courierAt: "16:10" },
  D("DP-2611-019", "2026-11-30", "rajhi", 38900, "7781203"),
  D("DP-2611-018", "2026-11-29", "rajhi", 44150, "7779655"),
  D("DP-2611-017", "2026-11-26", "snb", 52700, "2290418"),
  D("DP-2611-016", "2026-11-25", "rajhi", 28350, "7771802"),
  // Older this month (Show more).
  D("DP-2611-015", "2026-11-24", "rajhi", 36400, "7769310"),
  D("DP-2611-014", "2026-11-23", "snb", 41800, "2289905"),
  D("DP-2611-013", "2026-11-22", "rajhi", 47250, "7765021"),
  D("DP-2611-012", "2026-11-19", "rajhi", 33900, "7759874"),
  D("DP-2611-011", "2026-11-18", "snb", 39650, "2288712"),
  D("DP-2611-010", "2026-11-17", "rajhi", 42100, "7754406"),
  D("DP-2611-009", "2026-11-16", "rajhi", 45300, "7751239"),
  D("DP-2611-008", "2026-11-15", "snb", 50150, "2287930"),
  D("DP-2611-007", "2026-11-12", "rajhi", 31750, "7744518"),
  D("DP-2611-006", "2026-11-11", "rajhi", 37900, "7741163"),
  D("DP-2611-005", "2026-11-10", "snb", 40450, "2286611"),
  D("DP-2611-004", "2026-11-09", "rajhi", 43800, "7735902"),
  D("DP-2611-003", "2026-11-08", "rajhi", 48600, "7732247"),
  D("DP-2611-002", "2026-11-05", "snb", 29900, "2285308"),
  D("DP-2611-001", "2026-11-04", "rajhi", 35200, "7726690"),
]
/** "Deposited this week" counts from Sunday 29 Nov. */
export const WEEK_START = "2026-11-29"
export const NEXT_DP = 5

/* ------------------------------------------------------------------ custody */

export type CustodyStatus = "open" | "due" | "overdue" | "settled"
export type Custody = {
  id: string
  person: PersonId
  purpose: Bi
  /** ISO date given. */
  given: string
  amount: number
  spent: number
  receipts: number
  /** Settle by (ISO). Monthly floats have none. */
  due?: string
  /** "Monthly float" — kept and topped up every month. */
  monthly?: boolean
  receiptsUploaded?: boolean
  settled?: string
  from: TreasuryId
  note?: Bi
}
const C = (id: string, person: PersonId, en: string, ar: string, given: string, amount: number, settled: string): Custody => ({ id, person, purpose: bi(en, ar), given, amount, spent: amount, receipts: 3, settled, from: "main" })
export const CUSTODY: Custody[] = [
  { id: "CU-2611-021", person: "saad", purpose: bi("Fuel and tolls", "بنزين ورسوم طرق"), given: "2026-11-20", amount: 1500, spent: 0, receipts: 0, due: "2026-11-20", from: "main" },
  { id: "CU-2612-002", person: "hessa", purpose: bi("Reception petty cash", "نثرية الاستقبال"), given: "2026-12-01", amount: 1000, spent: 340, receipts: 3, due: "2026-12-03", from: "main" },
  { id: "CU-2611-024", person: "rakan", purpose: bi("Urgent lab supplies", "مستلزمات مختبر عاجلة"), given: "2026-11-28", amount: 1000, spent: 860, receipts: 4, due: "2026-12-03", receiptsUploaded: true, from: "main" },
  { id: "CU-2611-015", person: "majed", purpose: bi("Pharmacy change float", "فكّة الصيدلية"), given: "2026-11-01", amount: 2000, spent: 0, receipts: 0, monthly: true, from: "main" },
  { id: "CU-2612-003", person: "hind", purpose: bi("Courier and stamps", "بريد وطوابع"), given: today, amount: 2000, spent: 0, receipts: 0, due: "2026-12-09", from: "main" },
  C("CU-2611-012", "fahad", "Fuel", "بنزين", "2026-11-15", 800, "2026-11-30"),
  // Settled earlier (Show more): with Fahad's, 9 this month for SAR 14,200.
  C("CU-2611-011", "saad", "Fuel and tolls", "بنزين ورسوم طرق", "2026-11-12", 2000, "2026-11-26"),
  C("CU-2611-010", "hessa", "Reception petty cash", "نثرية الاستقبال", "2026-11-10", 1500, "2026-11-24"),
  C("CU-2611-009", "rakan", "Lab equipment repair", "تصليح أجهزة المختبر", "2026-11-09", 3000, "2026-11-23"),
  C("CU-2611-008", "hind", "Office supplies", "مستلزمات مكتبية", "2026-11-08", 1200, "2026-11-19"),
  C("CU-2611-007", "fahad", "Fuel and tolls", "بنزين ورسوم طرق", "2026-11-05", 1700, "2026-11-17"),
  C("CU-2611-006", "hessa", "Patient refreshments", "ضيافة المراجعين", "2026-11-04", 2000, "2026-11-16"),
  C("CU-2611-005", "saad", "Sample run tolls", "رسوم طرق توصيل العينات", "2026-11-03", 1000, "2026-11-12"),
  C("CU-2611-004", "hind", "Courier and stamps", "بريد وطوابع", "2026-11-02", 1000, "2026-11-10"),
]
export const NEXT_CU = 4
/** "Due this week" runs to Saturday 5 Dec. */
export const WEEK_END = "2026-12-05"
