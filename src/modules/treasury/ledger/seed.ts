import type { Bi } from "@/lib/mock/bi"
import type { CostCentre } from "./accounts"
import type { JournalEntry, JournalLine, LedgerExport, Period, SourceType } from "./types"

/*
 * v15.1 · The ledger's seed: balances brought forward at 31 Oct 2026 and every posted entry for November (plus 1 December),
 * generated deterministically. Account 1101 Cash – Main treasury reproduces the Figma numbers exactly: opening
 * 12,400.00 Dr, 92 debits for 186,420.00, 122 credits for 187,500.00 (3 of them manual), closing 11,320.00 Dr, and the
 * first ten entries as printed on page 1. Every entry balances, so Σdebit = Σcredit across the whole ledger.
 */

const b = (en: string, ar: string): Bi => ({ en, ar })
const r2 = (n: number) => Math.round(n * 100) / 100
const pad = (n: number, w: number) => String(n).padStart(w, "0")

/** Balances brought forward at 31 Oct 2026 (October is closed). Debit-normal positive, credit-normal negative. */
const OPEN: Record<string, number> = {
  "1101": 12400,
  "1102": 4000,
  "1111": 786200,
  "1112": 18450,
  "1121": 22300,
  "1122": 214800,
  "1131": 2500,
  "1141": 3120,
  "1151": 96400,
  "2101": -61250,
  "2201": -18960,
  "4101": -1920000,
  "4201": -640000,
  "4301": 38000,
  "5101": 1150000,
  "5104": 84000,
  "5105": 42000,
  "5201": 410000,
  "5301": 1200,
}
// Capital balances the trial balance.
OPEN["3101"] = r2(-Object.values(OPEN).reduce((n, v) => n + v, 0))
/** Signed balance (debit +, credit −) at the start of 1 Nov 2026, the first period in the ledger. */
export const OPENING: Readonly<Record<string, number>> = OPEN
export const FIRST_PERIOD = "2026-11"

export const PERIODS_SEED: Period[] = [
  { month: "2026-10", status: "closed", closedBy: "sultan", closedAt: "2026-11-03 09:20" },
  { month: "2026-11", status: "open" },
  { month: "2026-12", status: "open" },
]

/* ------------------------------------------------------------------ deterministic random */

function prng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ------------------------------------------------------------------ entry builders */

type Draft = Omit<JournalEntry, "id" | "period" | "status" | "postedAt"> & { time?: string }
const L = (accountCode: string, debit: number, credit: number, costCentre?: CostCentre): JournalLine => ({ accountCode, debit: r2(debit), credit: r2(credit), costCentre })
const src = (type: SourceType, id?: string) => ({ type, id })

const COUNTER: Record<"c1" | "c2" | "pharmacy", Bi> = { c1: b("Counter 1", "كاونتر 1"), c2: b("Counter 2", "كاونتر 2"), pharmacy: b("Pharmacy", "الصيدلية") }
const CASHIER: Record<"c1" | "c2" | "pharmacy", string[]> = { c1: ["abdullah", "noura"], c2: ["abdullah", "faisal"], pharmacy: ["lama", "majed"] }

function handover(day: string, sh: string, counter: "c1" | "c2" | "pharmacy", amount: number, by: string): Draft {
  const description =
    counter === "pharmacy" ? b("Cash sales · Pharmacy shift", "مبيعات نقدية · وردية الصيدلية") : b(`Shift handover · ${COUNTER[counter].en}`, `تسليم وردية · ${COUNTER[counter].ar}`)
  return { date: day, source: src("shift", sh), description, lines: [L("1101", amount, 0, counter), L("1102", 0, amount, counter)], createdBy: by }
}
/** A payment voucher with VAT: the expense net, 1141 the 15% VAT inside the amount, cash out of 1101. */
function paidOut(day: string, pv: string, amount: number, item: Bi, party: Bi, expense: string, cc: CostCentre): Draft {
  const net = r2(amount / 1.15)
  return {
    date: day,
    source: src("voucher", pv),
    description: b(`Paid out · ${item.en}`, `صرف · ${item.ar}`),
    printDescription: b(`Paid out · ${item.en}, ${party.en}`, `صرف · ${item.ar}، ${party.ar}`),
    lines: [L(expense, net, 0, cc), L("1141", r2(amount - net), 0, cc), L("1101", 0, amount, cc)],
    createdBy: "abdullah",
    approvedBy: "abdullah",
  }
}
function deposit(day: string, dp: string, amount: number, ref: string): Draft {
  return {
    date: day,
    source: src("deposit", dp),
    description: b("Bank deposit · Al Rajhi ••• 4410", "إيداع بنكي · الراجحي ••• 4410"),
    lines: [L("1111", amount, 0, "treasury"), L("1101", 0, amount, "treasury")],
    createdBy: "abdullah",
    caption: b(`Confirmed · bank ref ${ref}`, `مؤكد · مرجع البنك ${ref}`),
  }
}
function received(day: string, rv: string, amount: number, from: Bi, by: string): Draft {
  return {
    date: day,
    source: src("receipt", rv),
    description: b(`Received · ${from.en}`, `قبض · دفعة من ${from.ar}`),
    printDescription: b(`Received · ${from.en} on account`, `قبض · دفعة من ${from.ar}`),
    lines: [L("1101", amount, 0, "billing"), L("1121", 0, amount, "billing")],
    createdBy: by,
  }
}
function custodyGiven(day: string, cu: string, amount: number, who: Bi, purpose: Bi): Draft {
  return {
    date: day,
    source: src("custody", cu),
    description: b(`Custody given · ${who.en}`, `عهدة · ${who.ar}`),
    printDescription: b(`Custody given · ${who.en}, ${purpose.en}`, `عهدة · ${who.ar}، ${purpose.ar}`),
    lines: [L("1131", amount, 0, "home"), L("1101", 0, amount, "home")],
    createdBy: "abdullah",
  }
}
function custodyBack(day: string, cu: string, amount: number, who: Bi): Draft {
  return {
    date: day,
    source: src("custody", cu),
    description: b(`Custody returned · ${who.en}`, `عهدة رجعت · ${who.ar}`),
    lines: [L("1101", amount, 0, "home"), L("1131", 0, amount, "home")],
    createdBy: "abdullah",
  }
}
function manual(day: string, amount: number, over: boolean, counter: "c1" | "c2"): Draft {
  const c = COUNTER[counter]
  return {
    date: day,
    source: src("manual"),
    description: over ? b(`Cash over · ${c.en}`, `زيادة صندوق · ${c.ar}`) : b(`Cash short written off · ${c.en}`, `عجز صندوق مشطوب · ${c.ar}`),
    lines: over ? [L("1101", amount, 0, counter), L("5301", 0, amount, counter)] : [L("5301", amount, 0, counter), L("1101", 0, amount, counter)],
    createdBy: "nawaf",
    approvedBy: "sultan",
    manualType: "adjustment",
  }
}

/* ------------------------------------------------------------------ entries for the other accounts */

const PATIENTS: Bi[] = [
  b("Hessa Al-Dossary", "حصة الدوسري"),
  b("Omar Al-Harbi", "عمر الحربي"),
  b("Nouf Al-Qahtani", "نوف القحطاني"),
  b("Saad Al-Mutairi", "سعد المطيري"),
  b("Abeer Al-Shahrani", "عبير الشهراني"),
  b("Yousef Al-Ghamdi", "يوسف الغامدي"),
]
const INSURERS: Bi[] = [b("Bupa", "بوبا"), b("Tawuniya", "التعاونية"), b("MedGulf", "ميدغلف")]
const PV_ITEMS: [Bi, Bi, string, CostCentre][] = [
  [b("lab reagents", "كواشف المختبر"), b("Gulf Diagnostics", "الخليج للتشخيص"), "5104", "lab"],
  [b("cleaning supplies", "مواد تنظيف"), b("Al Nahdi Trading", "النهدي للتجارة"), "5105", "admin"],
  [b("printer paper", "ورق طابعة"), b("Jarir Bookstore", "مكتبة جرير"), "5105", "admin"],
  [b("lab tubes", "أنابيب المختبر"), b("Gulf Diagnostics", "الخليج للتشخيص"), "5104", "lab"],
  [b("water delivery", "توصيل موية"), b("Nova Water", "مياه نوفا"), "5105", "admin"],
  [b("courier fees", "رسوم المندوب"), b("SMSA Express", "سمسا"), "5105", "admin"],
  [b("glucose strips", "شرائط السكر"), b("Medico Supplies", "ميديكو"), "5104", "lab"],
  [b("office repairs", "صيانة المكتب"), b("Al Bayan Services", "البيان للخدمات"), "5105", "admin"],
]
const CUSTODY_TAKERS: [Bi, Bi][] = [
  [b("Sami Al-Rashid", "سامي الرشيد"), b("home-visit fuel", "وقود الزيارات المنزلية")],
  [b("Saad Al-Otaibi", "سعد العتيبي"), b("bank courier", "مشاوير البنك")],
  [b("Hind Al-Zahrani", "هند الزهراني"), b("office supplies", "أدوات مكتبية")],
  [b("Huda Al-Qahtani", "هدى القحطاني"), b("home-visit supplies", "مستلزمات الزيارات")],
  [b("Fahad Al-Ghamdi", "فهد الغامدي"), b("car service", "صيانة السيارة")],
  [b("Rakan Al-Dosari", "راكان الدوسري"), b("lab courier", "مندوب المختبر")],
]

function otherEntry(kind: number, day: string, n: number, rnd: () => number): Draft {
  const amt = (lo: number, hi: number, step = 5) => Math.round((lo + rnd() * (hi - lo)) / step) * step
  const yymm = day.slice(2, 4) + day.slice(5, 7)
  const ins = INSURERS[n % INSURERS.length]
  switch (kind % 10) {
    case 0: {
      const a = amt(1500, 4200)
      return { date: day, source: src("sale", `SR-${yymm}-${pad(n, 4)}`), description: b("Cash sales · Counter 1", "مبيعات نقدية · كاونتر 1"), lines: [L("1102", a, 0, "c1"), L("4101", 0, a, "c1")], createdBy: "noura" }
    }
    case 1: {
      const a = amt(2200, 6800)
      return { date: day, source: src("payment", `PM-${yymm}-${pad(n, 4)}`), description: b("Card payments · mada and cards", "مدفوعات الشبكة · مدى والبطاقات"), lines: [L("1112", a, 0, "c1"), L("4101", 0, a, "c1")], createdBy: "system" }
    }
    case 2: {
      const a = amt(3500, 9800)
      return { date: day, source: src("invoice", `INV-${yymm}-${pad(n, 4)}`), description: b(`Insurer share · ${ins.en} invoices`, `حصة التأمين · فواتير ${ins.ar}`), lines: [L("1122", a, 0, "clinics"), L("4101", 0, a, "clinics")], createdBy: "system" }
    }
    case 3: {
      const a = amt(600, 1900)
      return { date: day, source: src("stock", `DS-${yymm}-${pad(n, 4)}`), description: b("Medicines dispensed · Pharmacy", "أدوية مصروفة · الصيدلية"), lines: [L("5201", a, 0, "pharmacy"), L("1151", 0, a, "pharmacy")], createdBy: "system" }
    }
    case 4: {
      const a = amt(2000, 6000)
      return { date: day, source: src("payment", `ST-${yymm}-${pad(n, 4)}`), description: b("Card settlement · mada to Al Rajhi", "تسوية الشبكة · مدى للراجحي"), lines: [L("1111", a, 0, "treasury"), L("1112", 0, a, "treasury")], createdBy: "system" }
    }
    case 5: {
      const a = amt(1200, 3600)
      return { date: day, source: src("sale", `SR-${yymm}-${pad(n, 4)}`), description: b("Cash sales · Pharmacy", "مبيعات نقدية · الصيدلية"), lines: [L("1102", a, 0, "pharmacy"), L("4201", 0, a, "pharmacy")], createdBy: "lama" }
    }
    case 6: {
      const a = amt(6000, 18000, 10)
      return { date: day, source: src("payment", `PM-${yymm}-${pad(n, 4)}`), description: b(`Insurer paid · ${ins.en}`, `سداد التأمين · ${ins.ar}`), lines: [L("1111", a, 0, "billing"), L("1122", 0, a, "billing")], createdBy: "system" }
    }
    case 7: {
      const a = amt(40, 260)
      return { date: day, source: src("discount", `DR-${yymm}-${pad(n, 3)}`), description: b("Discount approved", "خصم معتمد"), lines: [L("4301", a, 0, "billing"), L("1121", 0, a, "billing")], createdBy: "abdullah" }
    }
    case 8: {
      const a = amt(900, 2600)
      const net = r2(a / 1.15)
      return {
        date: day,
        source: src("invoice", `INV-${yymm}-${pad(n, 4)}`),
        description: b("Invoices · cash patients", "فواتير · مرضى كاش"),
        lines: [L("1121", a, 0, "clinics"), L("4101", 0, net, "clinics"), L("2201", 0, r2(a - net), "clinics")],
        createdBy: "system",
      }
    }
    default: {
      const a = amt(1100, 3200)
      return { date: day, source: src("sale", `SR-${yymm}-${pad(n, 4)}`), description: b("Cash sales · Counter 2", "مبيعات نقدية · كاونتر 2"), lines: [L("1102", a, 0, "c2"), L("4101", 0, a, "c2")], createdBy: "faisal" }
    }
  }
}

/* ------------------------------------------------------------------ November for 1101 (Figma numbers) */

const NOV = (d: number) => `2026-11-${pad(d, 2)}`

/** Page 1 of the printed ledger, each followed by how many entries for other accounts sit between it and the next. */
const PAGE_ONE: [Draft, number][] = [
  [handover(NOV(1), "SH-2611-002", "c2", 4740, "abdullah"), 2],
  [paidOut(NOV(1), "PV-2611-001", 1850, b("lab reagents", "كواشف المختبر"), b("Gulf Diagnostics", "الخليج للتشخيص"), "5104", "lab"), 4],
  [deposit(NOV(2), "DP-2611-001", 12000, "88214"), 2],
  [handover(NOV(2), "SH-2611-006", "pharmacy", 6380, "lama"), 5],
  [received(NOV(3), "RV-2611-003", 2350, PATIENTS[0], "reem"), 2],
  [custodyGiven(NOV(3), "CU-2611-001", 500, CUSTODY_TAKERS[0][0], CUSTODY_TAKERS[0][1]), 2],
  [handover(NOV(3), "SH-2611-011", "c1", 3915, "abdullah"), 6],
  [paidOut(NOV(4), "PV-2611-004", 640, b("cleaning supplies", "مواد تنظيف"), b("Al Nahdi Trading", "النهدي للتجارة"), "5105", "admin"), 3],
  [handover(NOV(4), "SH-2611-014", "pharmacy", 5210, "lama"), 4],
  [deposit(NOV(5), "DP-2611-002", 15000, "88391"), 0],
]

/** Targets for 1101 in November (Figma KPIs). */
export const NOV_1101 = { opening: 12400, debit: 186420, credit: 187500, debits: 92, credits: 122, closing: 11320 }

function november(): Draft[][] {
  const rnd = prng(15_1_2026)
  const out: Draft[][] = []
  /** 1101 entries by day (5..30) in the order they happen. */
  const days: Draft[][] = Array.from({ length: 31 }, () => [])
  const seq = { sh: 15, pv: 5, dp: 3, rv: 4, cu: 2 }
  const counters: ("c1" | "c2" | "pharmacy")[] = ["c1", "c2", "pharmacy"]

  // Handovers: three a day (78), weights by counter, scaled to the debit total left after the fixed debits.
  const receipts = [1200, 860, 2150, 640, 1480]
  const returns = [120, 85.5, 210]
  const overs = [45]
  const fixedDebit = [...receipts, ...returns, ...overs].reduce((n, v) => n + v, 0)
  const pageOneDebit = 4740 + 6380 + 2350 + 3915 + 5210
  const pageOneCredit = 1850 + 12000 + 500 + 640 + 15000
  const handoverTotal = r2(NOV_1101.debit - pageOneDebit - fixedDebit)
  const base = { c1: 2400, c2: 1700, pharmacy: 2000 }
  const hw: number[] = []
  for (let d = 5; d <= 30; d++) for (const c of counters) hw.push(base[c] * (0.7 + rnd() * 0.6))
  const hSum = hw.reduce((n, v) => n + v, 0)
  const hAmt = hw.map((w) => Math.round((w * handoverTotal) / hSum / 5) * 5)
  hAmt[hAmt.length - 1] = r2(handoverTotal - hAmt.slice(0, -1).reduce((n, v) => n + v, 0))

  // Payment vouchers (100), custody given (6) and two manual write-offs: the credits left after page 1 and the deposits.
  const custody = [750, 300, 1000, 400, 600, 500]
  const shorts = [60, 35]
  const depositsTotal = 100000
  const pvTotal = r2(NOV_1101.credit - pageOneCredit - depositsTotal - custody.reduce((n, v) => n + v, 0) - shorts.reduce((n, v) => n + v, 0))
  const pw = Array.from({ length: 100 }, () => 0.3 + rnd() * 1.5)
  const pSum = pw.reduce((n, v) => n + v, 0)
  const pAmt = pw.map((w) => Math.round((w * pvTotal) / pSum / 5) * 5)
  pAmt[pAmt.length - 1] = r2(pvTotal - pAmt.slice(0, -1).reduce((n, v) => n + v, 0))

  // Lay the month out: each day three handovers, about four payment vouchers, the odd receipt / custody / manual entry.
  let hi = 0
  let pi = 0
  const pvDays = Array.from({ length: 100 }, (_, i) => 5 + Math.floor((i * 26) / 100))
  const extraDebits: [number, (d: string) => Draft][] = [
    [7, (d) => received(d, `RV-2611-${pad(seq.rv++, 3)}`, receipts[0], PATIENTS[1], "reem")],
    [10, (d) => custodyBack(d, "CU-2611-001", returns[0], CUSTODY_TAKERS[0][0])],
    [12, (d) => received(d, `RV-2611-${pad(seq.rv++, 3)}`, receipts[1], PATIENTS[2], "noura")],
    [15, (d) => manual(d, overs[0], true, "c1")],
    [16, (d) => received(d, `RV-2611-${pad(seq.rv++, 3)}`, receipts[2], PATIENTS[3], "reem")],
    [19, (d) => custodyBack(d, "CU-2611-003", returns[1], CUSTODY_TAKERS[2][0])],
    [21, (d) => received(d, `RV-2611-${pad(seq.rv++, 3)}`, receipts[3], PATIENTS[4], "faisal")],
    [25, (d) => custodyBack(d, "CU-2611-005", returns[2], CUSTODY_TAKERS[4][0])],
    [27, (d) => received(d, `RV-2611-${pad(seq.rv++, 3)}`, receipts[4], PATIENTS[5], "reem")],
  ]
  let ci = 0
  const extraCredits: [number, (d: string) => Draft][] = [
    ...[6, 9, 13, 18, 22, 26].map((day): [number, (d: string) => Draft] => [
      day,
      (d) => {
        const k = ci++
        const [who, why] = CUSTODY_TAKERS[k % CUSTODY_TAKERS.length]
        return custodyGiven(d, `CU-2611-${pad(seq.cu++, 3)}`, custody[k], who, why)
      },
    ]),
    [11, (d) => manual(d, shorts[0], false, "c2")],
    [24, (d) => manual(d, shorts[1], false, "c1")],
  ]
  for (let d = 5; d <= 30; d++) {
    const day = NOV(d)
    const list = days[d]
    for (const c of counters) {
      list.push(handover(day, `SH-2611-${pad(seq.sh++, 3)}`, c, hAmt[hi++], CASHIER[c][d % 2]))
      while (pi < 100 && pvDays[pi] === d && list.filter((x) => x.source.type === "voucher").length < Math.ceil(((counters.indexOf(c) + 1) * pvDays.filter((x) => x === d).length) / 3)) {
        const [item, party, exp, cc] = PV_ITEMS[pi % PV_ITEMS.length]
        list.push(paidOut(day, `PV-2611-${pad(seq.pv++, 3)}`, pAmt[pi++], item, party, exp, cc))
      }
    }
    for (const [at, make] of extraDebits) if (at === d) list.push(make(day))
    for (const [at, make] of extraCredits) if (at === d) list.splice(1, 0, make(day))
  }
  // Deposits: on these mornings up to SAR 11,000 goes to the bank; the last one, after closing on the 30th, takes what's left.
  const depositDays = [8, 11, 14, 17, 20, 23, 26, 29, 30]
  let bal = NOV_1101.opening + pageOneDebit - pageOneCredit
  let deposited = 0
  for (let d = 5; d <= 30; d++) {
    const at = depositDays.indexOf(d)
    if (at >= 0) {
      const isLast = at === depositDays.length - 1
      const amount = isLast ? r2(depositsTotal - deposited) : Math.min(11000, Math.floor((bal * 0.9) / 1000) * 1000)
      deposited += amount
      const dep = deposit(NOV(d), `DP-2611-${pad(seq.dp++, 3)}`, amount, String(88391 + (at + 1) * 137))
      if (isLast) days[d].push(dep)
      else days[d].unshift(dep)
    }
    for (const x of days[d]) bal += x.lines.filter((l) => l.accountCode === "1101").reduce((n, l) => n + l.debit - l.credit, 0)
  }
  // Page one's days (1–4, and 5 before the rest) then the generated days.
  const byDay = new Map<string, Draft[]>()
  for (const [x] of PAGE_ONE) byDay.set(x.date, [...(byDay.get(x.date) ?? []), x])
  for (let d = 5; d <= 30; d++) byDay.set(NOV(d), [...(byDay.get(NOV(d)) ?? []), ...days[d]])
  for (const [, list] of [...byDay.entries()].sort(([a], [z]) => a.localeCompare(z))) out.push(list)
  return out
}

/* ------------------------------------------------------------------ build */

function build(): JournalEntry[] {
  const rnd = prng(4410)
  const entries: JournalEntry[] = []
  const no: Record<string, number> = {}
  const push = (x: Draft, minutes: number) => {
    const period = x.date.slice(0, 7)
    const yymm = period.slice(2, 4) + period.slice(5, 7)
    no[yymm] = (no[yymm] ?? 0) + 1
    const time = `${pad(8 + Math.floor(minutes / 60), 2)}:${pad(minutes % 60, 2)}`
    entries.push({ ...x, id: `JE-${yymm}-${pad(no[yymm], 4)}`, period, status: "posted", postedAt: `${x.date} ${time}` })
  }
  let other = 0
  const others = (day: string, n: number, t: { m: number }) => {
    for (let i = 0; i < n; i++) {
      t.m += 7
      push(otherEntry(other, day, other + 1, rnd), Math.min(t.m, 839))
      other++
    }
  }
  // November: page one exactly as printed (with the entries for other accounts between them), then the generated days.
  const pageOne = new Set(PAGE_ONE.map(([x]) => x))
  const gaps = new Map(PAGE_ONE.map(([x, n]) => [x, n]))
  for (const list of november()) {
    const t = { m: 130 }
    const day = list[0].date
    for (const x of list) {
      t.m += 9
      push(x, Math.min(t.m, 839))
      others(day, pageOne.has(x) ? (gaps.get(x) ?? 0) : rnd() < 0.5 ? 1 : 2, t)
    }
  }
  // 1 December: the month's first day before today's work (today's flows post on top, this session).
  const dec = "2026-12-01"
  const t = { m: 30 }
  const decList: Draft[] = [
    deposit(dec, "DP-2612-001", 9000, "88902"),
    handover(dec, "SH-2612-001", "c1", 3480, "abdullah"),
    paidOut(dec, "PV-2612-001", 420, PV_ITEMS[4][0], PV_ITEMS[4][1], "5105", "admin"),
    handover(dec, "SH-2612-002", "c2", 2615, "abdullah"),
    handover(dec, "SH-2612-003", "pharmacy", 2890, "lama"),
  ]
  for (const x of decList) {
    t.m += 11
    push(x, t.m)
    others(dec, 2, t)
  }
  return entries
}

export const SEED_ENTRIES: JournalEntry[] = build()

/**
 * v17.1 · One manual entry waiting for the finance manager when the session starts: Nawaf's accrual for lab reagents that
 * came in on 30 November with the supplier's invoice still to follow. Not on the ledger until approved (it never touches
 * 1101, so the Figma numbers stay); it gives "Approve a journal entry" something real to approve.
 */
export const SEED_PENDING: Omit<JournalEntry, "id"> = {
  date: "2026-11-30",
  period: "2026-11",
  source: { type: "manual" },
  description: b("Accrued lab reagents · invoice to follow", "استحقاق كواشف مختبر · الفاتورة بعدين"),
  lines: [L("5104", 1850, 0, "lab"), L("2101", 0, 1850, "lab")],
  status: "pending",
  createdBy: "nawaf",
  manualType: "accrual",
}

/** The export the Figma print shows (page 1 of the November ledger for 1101), so "Verify a printed copy" finds LG-7K4-Q2M. */
export const SEED_EXPORT: Omit<LedgerExport, "hash"> = { code: "LG-7K4-Q2M", accounts: ["1101"], period: "2026-11", format: "pdf", language: "en", by: "nawaf", at: "2026-12-02 12:40" }
