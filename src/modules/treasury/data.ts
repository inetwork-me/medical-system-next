import type { Bi } from "@/lib/mock/bi"
import { expectedCash, type ExpectedParts, type NoteCount, type ShortfallDecision } from "./rules"

const bi = (en: string, ar: string): Bi => ({ en, ar })

/**
 * Treasury seed data (Figma file 5, page "Treasury", v12.0). Al Noor · Olaya on Wednesday 2 Dec 2026, around 12:15.
 * Every figure is the design's; the totals the screens print are derived from these records, so they agree everywhere
 * (cash in treasuries = the open drawers' expected cash; the Counter 2 shortfall is SAR 180 on every screen).
 */

export const TODAY = "2026-12-02"
export const NOW = "12:15"
export const BRANCH = bi("Olaya", "العليا")

/* ------------------------------------------------------------------ people */

export type PersonId = string
/** `f` picks the feminine Arabic verb ("حصّلتها نورة" / "حصّلها فيصل"). */
export type Person = { id: PersonId; name: Bi; first: Bi; f?: boolean; role?: Bi; mobile?: string }
const P = (id: string, en: string, ar: string, f?: boolean, role?: [string, string]): Person => ({
  id,
  name: bi(en, ar),
  first: bi(en.split(" ")[0], ar.split(" ")[0]),
  f,
  role: role ? bi(role[0], role[1]) : undefined,
})
export const PEOPLE: Person[] = [
  P("abdullah", "Abdullah Al-Qahtani", "عبدالله القحطاني", false, ["Treasurer", "أمين الخزينة"]),
  P("noura", "Noura Al-Harbi", "نورة الحربي", true, ["Cashier", "كاشير"]),
  P("faisal", "Faisal Al-Shehri", "فيصل الشهري", false, ["Cashier", "كاشير"]),
  P("lama", "Lama Al-Otaibi", "لمى العتيبي", true, ["Pharmacy cashier", "كاشير الصيدلية"]),
  P("reem", "Reem Al-Mutairi", "ريم المطيري", true, ["Cashier", "كاشير"]),
  P("majed", "Majed Al-Shammari", "ماجد الشمري", false, ["Pharmacy", "الصيدلية"]),
  P("nasser", "Nasser Al-Dossary", "ناصر الدوسري", false, ["Cashier", "كاشير"]),
]
export const person = (id: PersonId): Person => PEOPLE.find((p) => p.id === id) ?? { id, name: bi(id, id), first: bi(id, id) }
/** The treasurer who reviews handovers and the cashiers who can open a drawer. */
export const TREASURER: PersonId = "abdullah"
export const CASHIERS: PersonId[] = ["noura", "faisal", "lama", "reem", "nasser", "majed"]

/* ------------------------------------------------------------------ treasuries */

export type TreasuryId = "main" | "c1" | "c2" | "pharmacy"
export type Treasury = { id: TreasuryId; type: "main" | "counter"; name: Bi; short: Bi; full: Bi }
export const TREASURIES: Treasury[] = [
  { id: "main", type: "main", name: bi("Main treasury", "الخزينة الرئيسية"), short: bi("Main · Olaya", "الرئيسية · العليا"), full: bi("Main treasury · Olaya", "الخزينة الرئيسية · العليا") },
  { id: "c1", type: "counter", name: bi("Counter 1", "كاونتر 1"), short: bi("Counter 1", "كاونتر 1"), full: bi("Counter 1 · Olaya", "كاونتر 1 · العليا") },
  { id: "c2", type: "counter", name: bi("Counter 2", "كاونتر 2"), short: bi("Counter 2", "كاونتر 2"), full: bi("Counter 2 · Olaya", "كاونتر 2 · العليا") },
  { id: "pharmacy", type: "counter", name: bi("Pharmacy counter", "كاونتر الصيدلية"), short: bi("Pharmacy", "الصيدلية"), full: bi("Pharmacy counter · Olaya", "كاونتر الصيدلية · العليا") },
]
export const treasury = (id: TreasuryId) => TREASURIES.find((t) => t.id === id)!
/**
 * Where payments land: Billing and the Sales counter collect at Counter 1 (the design's counter cart: "Cashier Noura
 * Al-Harbi · shift SH-2612-031"); pharmacy dispensing co-pays at the Pharmacy counter.
 */
export const PAYMENT_TREASURY: Record<"billing" | "sales" | "pharmacy", TreasuryId> = { billing: "c1", sales: "c1", pharmacy: "pharmacy" }

/* ------------------------------------------------------------------ shifts */

export type ShiftStatus = "open" | "handedOver" | "accepted" | "returned"
export type PaidOutLine = { ref: string; label: Bi; amount: number }
export type Shift = {
  id: string
  treasury: TreasuryId
  /** Night shifts show "Counter 1 night". */
  night?: boolean
  cashier: PersonId
  /** "07:30", or yesterday's "22:00". */
  openedAt: string
  openedYesterday?: boolean
  /** The main treasury opens with its balance ("Opening SAR 12,400"), counters with a float. */
  float: number
  floatBy?: PersonId
  /** The parts of the expected cash (float + cash sales + cash on invoices + cash receipts − paid out). */
  sales: { amount: number; count: number }
  invoices: { amount: number; count: number }
  receipts: { amount: number; count: number }
  paidOut: PaidOutLine[]
  /** mada and cards in the shift, and whether the terminals agree. */
  cards: { amount: number; count: number; matches: boolean }
  counted?: { byNote: NoteCount[]; at: string; by: PersonId }
  note?: Bi
  status: ShiftStatus
  /** Last sale ("Last sale 12:05"), handover time, or who accepted it and when. */
  lastSale?: string
  handedAt?: string
  accepted?: { by: PersonId; at: string }
  /** "Deposit due 1 pm" on the main treasury. */
  depositDue?: string
  /** Set when the treasurer accepts (what happens to a shortfall) or returns it (what to fix). */
  decision?: ShortfallDecision
  reviewNote?: Bi
  returnNote?: Bi
}

/** Expected cash of a shift, from its parts. */
export const partsOf = (s: Pick<Shift, "float" | "sales" | "invoices" | "receipts" | "paidOut">): ExpectedParts => ({
  float: s.float,
  cashSales: s.sales.amount,
  cashInvoices: s.invoices.amount,
  cashReceipts: s.receipts.amount,
  paidOut: s.paidOut.reduce((n, p) => n + p.amount, 0),
})
export const shiftExpected = (s: Shift) => expectedCash(partsOf(s))

const notes = (...pairs: [number, number][]): NoteCount[] => pairs.map(([note, count]) => ({ note, count }))

export const SHIFTS: Shift[] = [
  {
    id: "SH-2612-031",
    treasury: "c1",
    cashier: "noura",
    openedAt: "07:30",
    float: 500,
    floatBy: "abdullah",
    sales: { amount: 2040, count: 27 },
    invoices: { amount: 1320, count: 11 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 9860, count: 96, matches: true },
    status: "open",
    lastSale: "12:05",
  },
  {
    id: "SH-2612-030",
    treasury: "c2",
    cashier: "faisal",
    openedAt: "07:30",
    float: 500,
    floatBy: "abdullah",
    sales: { amount: 2870, count: 38 },
    invoices: { amount: 1800, count: 14 },
    receipts: { amount: 0, count: 0 },
    paidOut: [{ ref: "PV-2612-011", label: bi("cleaning supplies", "مستلزمات تنظيف"), amount: 250 }],
    cards: { amount: 6315, count: 41, matches: true },
    counted: { byNote: notes([500, 6], [100, 12], [50, 7], [10, 15], [5, 6], [1, 10]), at: "11:30", by: "faisal" },
    note: bi("Gave change twice by mistake", "عطيت الباقي مرتين بالغلط"),
    status: "handedOver",
    handedAt: "11:30",
  },
  {
    id: "SH-2612-029",
    treasury: "pharmacy",
    cashier: "lama",
    openedAt: "08:00",
    float: 300,
    floatBy: "abdullah",
    sales: { amount: 2960, count: 44 },
    invoices: { amount: 0, count: 0 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 11860, count: 383, matches: true },
    status: "open",
    lastSale: "12:11",
  },
  {
    id: "SH-2612-028",
    treasury: "main",
    cashier: "abdullah",
    openedAt: "07:00",
    float: 12400,
    sales: { amount: 0, count: 0 },
    invoices: { amount: 0, count: 0 },
    receipts: { amount: 31200, count: 6 },
    paidOut: [
      { ref: "RV-2612-006", label: bi("float · Counter 1", "فكّة · كاونتر 1"), amount: 500 },
      { ref: "PV-2612-010", label: bi("water and tea", "موية وشاي"), amount: 600 },
      { ref: "PV-2612-008", label: bi("printer paper", "ورق طابعة"), amount: 800 },
      { ref: "PV-2612-007", label: bi("courier", "مندوب توصيل"), amount: 500 },
    ],
    cards: { amount: 0, count: 0, matches: true },
    status: "open",
    depositDue: "13:00",
  },
  {
    id: "SH-2612-027",
    treasury: "c1",
    night: true,
    cashier: "reem",
    openedAt: "22:00",
    openedYesterday: true,
    float: 500,
    floatBy: "abdullah",
    sales: { amount: 1040, count: 16 },
    invoices: { amount: 600, count: 4 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 2310, count: 22, matches: true },
    counted: { byNote: notes([500, 2], [100, 9], [50, 4], [10, 5], [5, 2], [1, 0]), at: "07:20", by: "reem" },
    status: "handedOver",
    handedAt: "07:20",
  },
  {
    id: "SH-2612-026",
    treasury: "pharmacy",
    night: true,
    cashier: "majed",
    openedAt: "22:00",
    openedYesterday: true,
    float: 300,
    floatBy: "abdullah",
    sales: { amount: 1080, count: 21 },
    invoices: { amount: 0, count: 0 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 1940, count: 37, matches: true },
    counted: { byNote: notes([500, 2], [100, 3], [50, 1], [10, 3], [5, 0], [1, 0]), at: "07:30", by: "majed" },
    status: "accepted",
    handedAt: "07:30",
    accepted: { by: "abdullah", at: "07:45" },
  },
  {
    id: "SH-2612-025",
    treasury: "c2",
    night: true,
    cashier: "nasser",
    openedAt: "22:00",
    openedYesterday: true,
    float: 500,
    floatBy: "abdullah",
    sales: { amount: 820, count: 12 },
    invoices: { amount: 400, count: 3 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 1520, count: 15, matches: true },
    counted: { byNote: notes([500, 2], [100, 6], [50, 2], [10, 2], [5, 0], [1, 0]), at: "07:25", by: "nasser" },
    status: "accepted",
    handedAt: "07:25",
    accepted: { by: "abdullah", at: "07:40" },
  },
]
/** Next shift number ("Shift SH-2612-032 opened"). */
export const NEXT_SHIFT = 32
/** The shifts list shows 6 rows first ("Showing 6 of 7 today"). */
export const SHIFTS_PAGE = 6

/* ------------------------------------------------------------------ overview figures */

/** Collected today by method (Collected by method), before this session's payments. */
export const COLLECTED = {
  cash: { amount: 18420, count: 412 },
  mada: { amount: 31580, count: 655 },
  cards: { amount: 10590, count: 201 },
  transfer: { amount: 1150, count: 3 },
}
/** "+8% vs last Wed" / "Up 8% on last Wednesday". */
export const COLLECTED_CHANGE = 8
export const PAID_OUT_TODAY = { amount: 2150, vouchers: 4 }
export const DISCOUNTS_TODAY = { amount: 3480, invoices: 12, waiting: 1 }
export const DEPOSIT_DUE = { amount: 41200, by: "13:00", bank: bi("Al Rajhi · Olaya", "الراجحي · العليا") }
export const VOUCHERS_WAITING = { amount: 4600, oldestHours: 2 }
export const INVOICES_TODAY = 128
export const UNPAID_TODAY = 6

/* ------------------------------------------------------------------ today's invoices */

export type InvoiceState = "paid" | "unpaid" | "partly" | "discountAsked"
export type TodayInvoice = {
  no: string
  at: string
  patient: Bi
  doctor: Bi
  service: Bi
  /** Insurer name, or cash. */
  payer: Bi | null
  total: number
  paid: number
  left: number
  state: InvoiceState
  by?: PersonId
  discounted?: boolean
}
export const TODAY_INVOICES: TodayInvoice[] = [
  { no: "INV-2612-0318", at: "12:10", patient: bi("Sara Ahmed", "سارة أحمد"), doctor: bi("Dr. Khaled Mansour", "د. خالد منصور"), service: bi("Cardiology visit", "زيارة قلب"), payer: bi("Bupa", "بوبا"), total: 450, paid: 90, left: 0, state: "paid", by: "noura" },
  { no: "INV-2612-0317", at: "11:58", patient: bi("Mohammed Al-Ghamdi", "محمد الغامدي"), doctor: bi("Dr. Reem Al-Saud", "د. ريم آل سعود"), service: bi("Eye exam", "فحص عيون"), payer: null, total: 300, paid: 0, left: 300, state: "unpaid" },
  { no: "INV-2612-0316", at: "11:44", patient: bi("Huda Al-Zahrani", "هدى الزهراني"), doctor: bi("Dr. Omar Haddad", "د. عمر حداد"), service: bi("Dental filling", "حشوة أسنان"), payer: bi("Tawuniya", "التعاونية"), total: 820, paid: 100, left: 64, state: "partly", by: "faisal" },
  { no: "INV-2612-0315", at: "11:31", patient: bi("Ahmed Al-Dosari", "أحمد الدوسري"), doctor: bi("Dr. Khaled Mansour", "د. خالد منصور"), service: bi("ECG · 10% off", "تخطيط قلب · خصم ⁦10%⁩"), payer: null, total: 250, paid: 225, left: 0, state: "paid", by: "noura", discounted: true },
  { no: "INV-2612-0314", at: "11:20", patient: bi("Nouf Al-Qahtani", "نوف القحطاني"), doctor: bi("Lab · Olaya", "المختبر · العليا"), service: bi("CBC + lipid panel", "صورة دم + دهون"), payer: bi("MedGulf", "ميدغلف"), total: 380, paid: 76, left: 0, state: "paid", by: "lama" },
  { no: "INV-2612-0313", at: "11:02", patient: bi("Yousef Al-Harbi", "يوسف الحربي"), doctor: bi("Dr. Reem Al-Saud", "د. ريم آل سعود"), service: bi("Glasses fitting", "قياس نظارة"), payer: null, total: 600, paid: 0, left: 600, state: "discountAsked", by: "noura" },
]
