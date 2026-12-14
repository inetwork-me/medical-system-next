import type { Bi } from "@/lib/mock/bi"
import type { PersonId, TreasuryId } from "./data"

const bi = (en: string, ar: string): Bi => ({ en, ar })

/**
 * Treasury checks (Figma file 5 · Treasury · Reconciliation, Requests, Reports, v12.0). Wednesday 2 Dec 2026, 12:15.
 * The KPIs are worked out from these records: matched today SAR 33,870 = the five matched sources; the bank settlement
 * expects SAR 42,170 = every card machine's system total (mada 31,580 + cards 10,590, as Overview's Collected by method).
 */

/* ------------------------------------------------------------------ reconciliation */

export type MatchKind = "mada" | "cards" | "transfer"
export type Resolution = "declined" | "chargedTwice" | "askBank"
export type TerminalMatch = {
  id: string
  kind: MatchKind
  /** The desk it belongs to (transfers belong to the main treasury). */
  treasury: TreasuryId
  provider: "mada" | "Geidea" | "bank"
  /** "TID 3412 0871"; transfers show the bank account. */
  tid: string
  system: { total: number; count: number }
  bank: { total: number; count: number }
  /** Batch close time ("Batch closed 12:00"); transfers say where they came from. */
  closedAt?: string
  /** The payment the bank doesn't have (Check a difference). */
  missing?: { amount: number; at: string; approval: string }
  resolution?: Resolution
}
export const TERMINALS: TerminalMatch[] = [
  { id: "t-c1-mada", kind: "mada", treasury: "c1", provider: "mada", tid: "3412 0871", system: { total: 14620, count: 214 }, bank: { total: 14620, count: 214 }, closedAt: "12:00" },
  {
    id: "t-c2-mada",
    kind: "mada",
    treasury: "c2",
    provider: "mada",
    tid: "3412 0872",
    system: { total: 9450, count: 141 },
    bank: { total: 9330, count: 140 },
    missing: { amount: 120, at: "11:47", approval: "448812" },
  },
  { id: "t-ph-mada", kind: "mada", treasury: "pharmacy", provider: "mada", tid: "3412 0874", system: { total: 7510, count: 300 }, bank: { total: 7510, count: 300 }, closedAt: "12:05" },
  { id: "t-c1-cards", kind: "cards", treasury: "c1", provider: "Geidea", tid: "7720 114", system: { total: 6240, count: 118 }, bank: { total: 6240, count: 118 }, closedAt: "12:00" },
  { id: "t-ph-cards", kind: "cards", treasury: "pharmacy", provider: "Geidea", tid: "7720 115", system: { total: 4350, count: 83 }, bank: { total: 4350, count: 83 }, closedAt: "12:05" },
  { id: "t-transfers", kind: "transfer", treasury: "main", provider: "bank", tid: "SA03 ···· 4410", system: { total: 1150, count: 3 }, bank: { total: 1150, count: 3 } },
]
export const LAST_MATCH = "12:10"
export const MACHINES = { mada: 3, geidea: 2 }

/* ------------------------------------------------------------------ requests */

export type RequestType = "discount" | "cancelReceipt" | "reprint"
export type RequestStatus = "waiting" | "approved" | "rejected" | "logged" | "forwarded"
export type TreasuryRequest = {
  id: string
  type: RequestType
  /** Discounts: a percentage ("10%") or a fixed amount ("SAR 150"). */
  pct?: number
  fixed?: number
  /** The invoice or receipt it's about. */
  target: string
  targetTotal?: number
  patient: Bi
  /** −60 for a discount; the receipt's amount for a cancellation; none for a reprint. */
  amount?: number
  /** How a cancelled receipt was paid (cash stays in the drawer; a card is refunded to the card). */
  method?: "cash" | "mada"
  reason: Bi
  /** "returning patient" (the dialog's Asked by line). */
  askedNote?: Bi
  askedBy: PersonId
  at: string
  status: RequestStatus
  decidedBy?: "abdullah" | "finance"
  decidedAt?: string
  /** Reprints: which copy. */
  copy?: number
  treasury: TreasuryId
  /** v12.1: who it went to when it isn't the treasurer's (over 15%, or Treasury hidden → branch manager). */
  route?: "branchManager" | "financeManager"
  /** v12.1: where it was raised. */
  source?: "billing" | "sales"
}
/** Next request numbers (v12.1 raise side). */
export const NEXT_REQUEST = { discount: 22, cancelReceipt: 9, reprint: 32 }
export const REQUESTS: TreasuryRequest[] = [
  { id: "DR-2612-021", type: "discount", pct: 10, target: "INV-2612-0313", targetTotal: 600, patient: bi("Yousef Al-Harbi", "يوسف الحربي"), amount: -60, reason: bi("Returning patient, third pair", "مريض دائم، ثالث نظارة"), askedNote: bi("returning patient", "مريض دائم"), askedBy: "noura", at: "11:02", status: "waiting", treasury: "c1" },
  { id: "DR-2612-020", type: "discount", fixed: 150, target: "INV-2612-0309", targetTotal: 1200, patient: bi("Abeer Al-Shahrani", "عبير الشهراني"), amount: -150, reason: bi("Staff family member", "من أهل الموظفين"), askedNote: bi("staff family", "من أهل الموظفين"), askedBy: "faisal", at: "10:48", status: "waiting", treasury: "c2" },
  { id: "DR-2612-019", type: "discount", pct: 20, target: "SO-2612-0057", targetTotal: 650, patient: bi("Turki Al-Mutlaq", "تركي المطلق"), amount: -130, reason: bi("Bulk vitamins, over the 15% limit", "فيتامينات بالجملة، فوق حد ⁦15%⁩"), askedNote: bi("bulk order", "طلب بالجملة"), askedBy: "lama", at: "10:37", status: "waiting", treasury: "pharmacy" },
  { id: "CR-2612-008", type: "cancelReceipt", target: "R-OLY-004211", targetTotal: 300, patient: bi("Khalid Al-Anazi", "خالد العنزي"), amount: 300, method: "cash", reason: bi("Entered for the wrong patient", "انسجّل على مريض غلط"), askedBy: "noura", at: "10:20", status: "waiting", treasury: "c1" },
  { id: "CR-2612-007", type: "cancelReceipt", target: "R-OLY-004198", targetTotal: 150, patient: bi("Mona Al-Subaie", "منى السبيعي"), amount: 150, method: "mada", reason: bi("Paid twice by mada", "دفعت مرتين بمدى"), askedBy: "lama", at: "09:55", status: "waiting", treasury: "pharmacy" },
  { id: "RP-2612-031", type: "reprint", target: "INV-2612-0318", patient: bi("Sara Ahmed", "سارة أحمد"), reason: bi("Patient asked for a copy", "المريضة طلبت نسخة"), askedBy: "noura", at: "12:15", status: "logged", copy: 2, treasury: "c1" },
  // Show more: the rest of today's 9.
  { id: "RP-2612-030", type: "reprint", target: "R-OLY-004206", patient: bi("Fahad Al-Otaibi", "فهد العتيبي"), reason: bi("Insurer asked for a copy", "شركة التأمين طلبت نسخة"), askedBy: "lama", at: "10:05", status: "logged", copy: 2, treasury: "pharmacy" },
  { id: "DR-2612-018", type: "discount", pct: 5, target: "INV-2612-0301", targetTotal: 400, patient: bi("Reem Al-Ghamdi", "ريم الغامدي"), amount: -20, reason: bi("Loyalty member", "عضو في الولاء"), askedNote: bi("loyalty member", "عضو في الولاء"), askedBy: "noura", at: "08:40", status: "approved", decidedBy: "abdullah", decidedAt: "08:55", treasury: "c1" },
  { id: "DR-2612-017", type: "discount", pct: 25, target: "SO-2612-0049", targetTotal: 480, patient: bi("Saleh Al-Harthi", "صالح الحارثي"), amount: -120, reason: bi("Asked for a better price", "طلب سعر أحسن"), askedNote: bi("price match", "مطابقة سعر"), askedBy: "lama", at: "08:15", status: "rejected", decidedBy: "finance", decidedAt: "09:10", treasury: "pharmacy" },
]
/** KPI figures for the day (the design's), moved by this session's decisions. */
export const REQUEST_FIGURES = { reprintsToday: 4, doneToday: 6, rejectedToday: 1, totalToday: 9 }
export const REQUESTS_PAGE = 6

/* ------------------------------------------------------------------ reports */

export type ReportArea = "treasury" | "bank" | "collections"
export type Schedule = { freq: "daily" | "weekly" | "monthly"; at: Bi } | null
export type TreasuryReport = { id: string; name: Bi; desc: Bi; area: ReportArea; lastRun: { today?: string; date?: string }; schedule: Schedule }
const daily = { freq: "daily" as const, at: bi("23:00", "23:00") }
const sunday = { freq: "weekly" as const, at: bi("Sunday", "الأحد") }
export const REPORTS: TreasuryReport[] = [
  { id: "daily-treasury", name: bi("Daily treasury report", "التقرير اليومي للخزينة"), desc: bi("Opening, in, out and closing per treasury", "الافتتاح والداخل والخارج والإقفال لكل خزينة"), area: "treasury", lastRun: { today: "07:00" }, schedule: daily },
  { id: "treasury-period", name: bi("Treasury over a period", "الخزينة خلال فترة"), desc: bi("Movement and balance for any dates", "الحركة والرصيد لأي فترة"), area: "treasury", lastRun: { date: "2026-11-30" }, schedule: null },
  { id: "treasury-movements", name: bi("Treasury movements", "حركات الخزينة"), desc: bi("Every cash in and out, with who and why", "كل داخل وخارج، مين وليش"), area: "treasury", lastRun: { today: "11:40" }, schedule: null },
  { id: "treasury-statement", name: bi("Treasury statement", "كشف حساب خزينة"), desc: bi("Running balance of one treasury, printable", "رصيد متحرك لخزينة وحدة، قابل للطباعة"), area: "treasury", lastRun: { date: "2026-12-01" }, schedule: { freq: "monthly", at: bi("1st", "يوم 1") } },
  { id: "transfers", name: bi("Transfers between treasuries", "التحويلات بين الخزائن"), desc: bi("Floats, handovers and top-ups", "الفكّة والتسليمات والتعبئة"), area: "treasury", lastRun: { today: "07:30" }, schedule: null },
  { id: "balances", name: bi("Opening and closing balances", "أرصدة الافتتاح والإقفال"), desc: bi("Each treasury, each day", "كل خزينة، كل يوم"), area: "treasury", lastRun: { today: "07:00" }, schedule: daily },
  { id: "deposits", name: bi("Deposits and withdrawals", "الإيداعات والسحوبات"), desc: bi("Cash to and from the bank", "الكاش من وإلى البنك"), area: "bank", lastRun: { date: "2026-12-01" }, schedule: sunday },
  { id: "card-machines", name: bi("Card machines", "أجهزة الشبكة"), desc: bi("Totals per terminal against the bank", "مجموع كل جهاز مقابل البنك"), area: "bank", lastRun: { today: "12:00" }, schedule: daily },
  { id: "vouchers", name: bi("Cash vouchers", "سندات الكاش"), desc: bi("Receipts and payments with approvals", "القبض والصرف مع الاعتمادات"), area: "treasury", lastRun: { date: "2026-11-30" }, schedule: null },
  { id: "refunds", name: bi("Refunds", "المرتجعات النقدية"), desc: bi("Credit notes and money given back", "الإشعارات الدائنة والمبالغ المرجّعة"), area: "collections", lastRun: { date: "2026-11-29" }, schedule: null },
  { id: "discounts", name: bi("Discounts given", "الخصومات"), desc: bi("Who asked, who approved, how much", "مين طلب، مين وافق، وكم"), area: "collections", lastRun: { today: "11:00" }, schedule: sunday },
  { id: "cancelled-reprinted", name: bi("Cancelled and reprinted receipts", "الإيصالات الملغاة والمعاد طباعتها"), desc: bi("Every cancellation and copy, with reasons", "كل إلغاء ونسخة، مع السبب"), area: "collections", lastRun: { date: "2026-12-01" }, schedule: sunday },
]
