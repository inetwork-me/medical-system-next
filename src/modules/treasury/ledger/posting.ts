"use client"

import type { Bi } from "@/lib/mock/bi"
import type { CostCentre } from "./accounts"
import { postAuto, r2 } from "./store"
import type { JournalLine } from "./types"

/*
 * v15.1 · Posting rules (brief §2): one balanced entry per final source document. The source modules call these after
 * their own save; each call is a no-op when Treasury or its Ledger tab is off for the branch, and a module that is off
 * (Billing, Sales, Stock, Requests) simply never calls its rule. Posting never blocks the source flow (see postAuto).
 * VAT comes from the source document as the existing Billing / Sales tax setup computed it; no new tax logic here.
 */

type TreasuryId = "main" | "c1" | "c2" | "pharmacy"
type Method = "cash" | "mada" | "visa" | "applePay" | "transfer" | string

const L = (accountCode: string, debit: number, credit: number, costCentre?: CostCentre): JournalLine => ({ accountCode, debit: r2(debit), credit: r2(credit), costCentre })
/** The cash account a treasury's cash sits in: the main treasury is 1101, every counter drawer is 1102. */
export const cashAccount = (t: TreasuryId) => (t === "main" ? "1101" : "1102")
const centreOf = (t: TreasuryId): CostCentre => (t === "main" ? "treasury" : t)
/** Where money taken by a method lands: cash in the drawer, cards in card settlements, transfers straight in the bank. */
const moneyAccount = (method: Method, t: TreasuryId) => (method === "cash" ? cashAccount(t) : method === "transfer" ? "1111" : "1112")
const bi = (en: string, ar: string): Bi => ({ en, ar })

/** Counter / pharmacy sale (Sales): Dr cash or cards · Cr pharmacy sales (the shop's prices include their VAT as Sales sets it). */
export function postSale(o: { ref: string; method: Method; amount: number; treasury: TreasuryId; by?: string }) {
  return postAuto({
    source: { type: "sale", id: o.ref },
    description: bi(`Sale · ${o.ref}`, `بيع · ${o.ref}`),
    lines: [L(moneyAccount(o.method, o.treasury), o.amount, 0, centreOf(o.treasury)), L("4201", 0, o.amount, centreOf(o.treasury))],
    createdBy: o.by,
  })
}

/** Payment received on an invoice (Billing): Dr cash / bank / cards · Cr patients owe us. */
export function postInvoicePayment(o: { ref: string; method: Method; amount: number; treasury: TreasuryId; by?: string }) {
  return postAuto({
    source: { type: "payment", id: o.ref },
    description: bi(`Payment received · ${o.ref}`, `دفعة مستلمة · ${o.ref}`),
    lines: [L(moneyAccount(o.method, o.treasury), o.amount, 0, centreOf(o.treasury)), L("1121", 0, o.amount, "billing")],
    createdBy: o.by,
  })
}

/** Invoice issued (Billing): Dr patient share 1121 + insurer share 1122 · Cr clinic revenue (net) + VAT payable. */
export function postInvoice(o: { no: string; patient: number; insurer: number; vat: number; patientName?: Bi }) {
  const total = r2(o.patient + o.insurer)
  return postAuto({
    source: { type: "invoice", id: o.no },
    description: o.patientName ? bi(`Invoice · ${o.patientName.en}`, `فاتورة · ${o.patientName.ar}`) : bi(`Invoice ${o.no}`, `فاتورة ${o.no}`),
    lines: [L("1121", o.patient, 0, "clinics"), L("1122", o.insurer, 0, "clinics"), L("4101", 0, r2(total - o.vat), "clinics"), L("2201", 0, o.vat, "clinics")],
  })
}

/** Shift handover accepted: Dr 1101 what was counted · Cr 1102 what the drawer should hold · the difference to 5301. */
export function postHandover(o: { shift: string; treasury: TreasuryId; counted: number; expected: number; by: string; label: Bi }) {
  const diff = r2(o.counted - o.expected)
  const cc = centreOf(o.treasury)
  return postAuto({
    source: { type: "shift", id: o.shift },
    description: o.treasury === "pharmacy" ? bi("Cash sales · Pharmacy shift", "مبيعات نقدية · وردية الصيدلية") : bi(`Shift handover · ${o.label.en}`, `تسليم وردية · ${o.label.ar}`),
    lines: [L("1101", o.counted, 0, cc), L("1102", 0, o.expected, cc), diff < 0 ? L("5301", -diff, 0, cc) : L("5301", 0, diff, cc)],
    createdBy: o.by,
  })
}

/** Payment voucher paid: Dr the expense · Cr the treasury's cash. Receipt voucher: Dr cash · Cr patients owe us. */
export function postVoucher(o: { id: string; type: "payment" | "receipt"; amount: number; treasury: TreasuryId; reason: Bi; by: string; approvedBy?: string }) {
  const cash = cashAccount(o.treasury)
  const cc = centreOf(o.treasury)
  const lab = /lab|reagent|مختبر|كواشف/i.test(`${o.reason.en} ${o.reason.ar}`)
  if (o.type === "payment")
    return postAuto({
      source: { type: "voucher", id: o.id },
      description: bi(`Paid out · ${o.reason.en}`, `صرف · ${o.reason.ar}`),
      lines: [L(lab ? "5104" : "5105", o.amount, 0, lab ? "lab" : "admin"), L(cash, 0, o.amount, cc)],
      createdBy: o.by,
      approvedBy: o.approvedBy,
    })
  return postAuto({
    source: { type: "receipt", id: o.id },
    description: bi(`Received · ${o.reason.en}`, `قبض · ${o.reason.ar}`),
    lines: [L(cash, o.amount, 0, cc), L("1121", 0, o.amount, "billing")],
    createdBy: o.by,
  })
}

/** Bank deposit confirmed: Dr Al Rajhi · Cr the treasury's cash. */
export function postDeposit(o: { id: string; amount: number; from: TreasuryId; bankRef: string; by: string }) {
  return postAuto({
    source: { type: "deposit", id: o.id },
    description: bi("Bank deposit · Al Rajhi ••• 4410", "إيداع بنكي · الراجحي ••• 4410"),
    lines: [L("1111", o.amount, 0, "treasury"), L(cashAccount(o.from), 0, o.amount, centreOf(o.from))],
    createdBy: o.by,
    caption: bi(`Confirmed · bank ref ${o.bankRef}`, `مؤكد · مرجع البنك ${o.bankRef}`),
  })
}

/** Custody given: Dr staff custody · Cr cash. */
export function postCustodyGiven(o: { id: string; amount: number; from: TreasuryId; person: Bi; by: string }) {
  return postAuto({
    source: { type: "custody", id: o.id },
    description: bi(`Custody given · ${o.person.en}`, `عهدة · ${o.person.ar}`),
    lines: [L("1131", o.amount, 0, "home"), L(cashAccount(o.from), 0, o.amount, centreOf(o.from))],
    createdBy: o.by,
  })
}

/** Custody settled: Dr the expenses it paid (receipts) + Dr cash for what came back · Cr staff custody. */
export function postCustodySettled(o: { id: string; spent: number; returned: number; from: TreasuryId; person: Bi; by: string }) {
  return postAuto({
    source: { type: "custody", id: o.id },
    description: bi(`Custody settled · ${o.person.en}`, `تسوية عهدة · ${o.person.ar}`),
    lines: [L("5105", o.spent, 0, "home"), L(cashAccount(o.from), o.returned, 0, centreOf(o.from)), L("1131", 0, r2(o.spent + o.returned), "home")],
    createdBy: o.by,
  })
}

/** Cash a nurse collects at a home visit (held as custody): Dr staff custody · Cr patients owe us. */
export function postHomeVisitCash(o: { id: string; amount: number; person: Bi }) {
  return postAuto({
    source: { type: "custody", id: o.id },
    description: bi(`Home visit cash · ${o.person.en}`, `كاش الزيارات المنزلية · ${o.person.ar}`),
    lines: [L("1131", o.amount, 0, "home"), L("1121", 0, o.amount, "home")],
  })
}

/** Approved discount (Requests): Dr discounts given · Cr patients owe us. */
export function postDiscount(o: { id: string; amount: number; target: string; by: string }) {
  return postAuto({
    source: { type: "discount", id: o.id },
    description: bi(`Discount approved · ${o.target}`, `خصم معتمد · ${o.target}`),
    lines: [L("4301", o.amount, 0, "billing"), L("1121", 0, o.amount, "billing")],
    createdBy: o.by,
    approvedBy: o.by,
  })
}

/** Medicines dispensed (Stock, when it's on): Dr cost of medicines sold · Cr pharmacy stock, at cost. */
export function postDispensed(o: { ref: string; cost: number }) {
  return postAuto({
    source: { type: "stock", id: o.ref },
    description: bi(`Medicines dispensed · ${o.ref}`, `أدوية مصروفة · ${o.ref}`),
    lines: [L("5201", o.cost, 0, "pharmacy"), L("1151", 0, o.cost, "pharmacy")],
  })
}
