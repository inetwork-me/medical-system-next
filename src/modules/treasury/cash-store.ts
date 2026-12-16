"use client"

import type { Bi } from "@/lib/mock/bi"
import { NOW, TODAY, TREASURER, person, type PersonId, type TreasuryId } from "./data"
import { clock, merged, sessionStore } from "./kit"
import { postCash } from "./store"
import { postCustodyGiven, postCustodySettled, postDeposit, postHomeVisitCash, postVoucher } from "./ledger/posting"
import { custodyLeft, round2, voucherApprover } from "./rules"
import {
  CUSTODY,
  DEPOSITS,
  NEXT_CU,
  NEXT_DP,
  NEXT_PV,
  NEXT_RV,
  RECEIVED_TODAY,
  STAFF,
  VOUCHERS,
  WEEK_END,
  bank,
  type BankId,
  type Custody,
  type CustodyStatus,
  type Deposit,
  type Voucher,
  type VoucherType,
} from "./cash-data"

/**
 * Vouchers, deposits and custody: the design's records plus this session's changes. Cash that actually moves (a payment
 * voucher paid, a receipt recorded, a deposit handed to the bank, custody given or returned) goes through the shift store's
 * postCash, so the treasury's expected cash and the Overview follow.
 */

type State = {
  vouchers: Record<string, Voucher>
  addedVouchers: Voucher[]
  deposits: Record<string, Deposit>
  addedDeposits: Deposit[]
  custody: Record<string, Custody>
  addedCustody: Custody[]
  seq: { pv: number; rv: number; dp: number; cu: number }
}
const EMPTY: State = { vouchers: {}, addedVouchers: [], deposits: {}, addedDeposits: [], custody: {}, addedCustody: [], seq: { pv: NEXT_PV, rv: NEXT_RV, dp: NEXT_DP, cu: NEXT_CU } }
const store = sessionStore<State>("ms.treasury.cash", EMPTY)

const vouchersOf = merged<State, Voucher>(VOUCHERS, (x) => x.id, (s) => s.vouchers, (s) => s.addedVouchers)
const depositsOf = merged<State, Deposit>(DEPOSITS, (x) => x.id, (s) => s.deposits, (s) => s.addedDeposits)
const custodyOf = merged<State, Custody>(CUSTODY, (x) => x.id, (s) => s.custody, (s) => s.addedCustody)

export const useVouchers = () => store.useSlice(vouchersOf)
export const useDeposits = () => store.useSlice(depositsOf)
export const useCustody = () => store.useSlice(custodyOf)
export const useCashSeq = () => store.useSlice((s) => s.seq)

/** Anyone who appears on a voucher or holds custody: cashiers and the treasurer, plus drivers, reception, lab and admin. */
export const who = (id: PersonId): { name: Bi; first: Bi; role?: Bi; f?: boolean } => STAFF.find((s) => s.id === id) ?? person(id)

const pv = (n: number) => `PV-2612-${String(n).padStart(3, "0")}`
const rv = (n: number) => `RV-2612-${String(n).padStart(3, "0")}`
const dp = (n: number) => `DP-2612-${String(n).padStart(3, "0")}`
const cu = (n: number) => `CU-2612-${String(n).padStart(3, "0")}`

const minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

/* ------------------------------------------------------------------ contract used by the Overview and the frame */

/** Vouchers to approve: count, amount, and how long the oldest has waited ("oldest 2 h"). */
export function useVoucherFigures(): { toApprove: number; amount: number; oldestHours: number } {
  const list = useVouchers().filter((v) => v.status === "toApprove")
  const oldest = list.reduce((m, v) => Math.max(m, v.day === TODAY ? minutes(NOW) - minutes(v.at) : 24 * 60), 0)
  return { toApprove: list.length, amount: round2(list.reduce((n, v) => n + v.amount, 0)), oldestHours: Math.max(1, Math.round(oldest / 60)) }
}

/** Paid out today: payment vouchers paid today (SAR 2,150 · 4 in the design). */
export function usePaidOutToday(): { amount: number; vouchers: number } {
  const list = useVouchers().filter((v) => v.type === "payment" && v.status === "paid" && v.day === TODAY)
  return { amount: round2(list.reduce((n, v) => n + v.amount, 0)), vouchers: list.length }
}

/** Received today: the design's floats and returns plus receipt vouchers recorded this session. */
export function useReceivedToday(): { amount: number; receipts: number } {
  const added = useVouchers().filter((v) => v.type === "receipt" && v.status === "done" && v.day === TODAY && !VOUCHERS.some((x) => x.id === v.id))
  return { amount: round2(RECEIVED_TODAY.amount + added.reduce((n, v) => n + v.amount, 0)), receipts: RECEIVED_TODAY.receipts + added.length }
}

/** The deposit due today (null once it's recorded). */
export function useDepositDue(): { amount: number; by: string; bank: Bi; id: string } | null {
  const d = useDeposits().find((x) => x.status === "due")
  if (!d) return null
  const bk = bank(d.bank)
  return { id: d.id, amount: d.amount, by: d.dueBy ?? "13:00", bank: { en: `${bk.short.en} · Olaya`, ar: `${bk.short.ar} · العليا` } }
}

/* ------------------------------------------------------------------ vouchers */

const attachKind = (file: string): "quote" | "invoice" | "receipt" => (/quote/i.test(file) ? "quote" : /inv|^AB-/i.test(file) ? "invoice" : "receipt")
const ATTACHED = { quote: ["quote attached", "عرض السعر مرفق"], invoice: ["invoice attached", "الفاتورة مرفقة"], receipt: ["receipt attached", "الإيصال مرفق"] } as const

/** New voucher: a payment waits for its approver (branch manager up to SAR 1,000, finance manager over); a receipt needs no
 * approval, so it's done at once and the cash lands in the treasury. Returns null when a receipt's treasury has no open shift. */
export function sendVoucher(o: { type: VoucherType; treasury: TreasuryId; amount: number; reason: Bi; party: Bi; attachment?: string; askedBy: PersonId }) {
  const s = store.read()
  const isPay = o.type === "payment"
  const id = isPay ? pv(s.seq.pv) : rv(s.seq.rv)
  const att = o.attachment
  const partyLine: Bi = att
    ? { en: `${o.party.en} · ${ATTACHED[attachKind(att)][0]}`, ar: `${o.party.ar} · ${ATTACHED[attachKind(att)][1]}` }
    : isPay
      ? { en: `${o.party.en} · no receipt yet`, ar: `${o.party.ar} · بدون إيصال للحين` }
      : { en: `From ${o.party.en}`, ar: `من ${o.party.ar}` }
  const v: Voucher = { id, type: o.type, treasury: o.treasury, amount: round2(o.amount), reason: o.reason, party: o.party, partyLine, attachment: att, askedBy: o.askedBy, day: TODAY, at: clock(), status: isPay ? "toApprove" : "done" }
  if (!isPay && !postCash({ treasury: o.treasury, amount: v.amount, ref: id, label: o.reason })) return null
  const next = store.read()
  store.commit({ ...next, addedVouchers: [v, ...next.addedVouchers], seq: isPay ? { ...next.seq, pv: next.seq.pv + 1 } : { ...next.seq, rv: next.seq.rv + 1 } })
  return { id, approver: voucherApprover(v.amount) }
}

function saveVoucher(v: Voucher) {
  const s = store.read()
  const added = s.addedVouchers.some((x) => x.id === v.id)
  store.commit({ ...s, addedVouchers: added ? s.addedVouchers.map((x) => (x.id === v.id ? v : x)) : s.addedVouchers, vouchers: added ? s.vouchers : { ...s.vouchers, [v.id]: v } })
}

/** Approve and pay: the cash leaves the voucher's treasury. Returns false when that treasury has no open shift. */
export function approveVoucher(id: string, note?: Bi) {
  const v = vouchersOf(store.read()).find((x) => x.id === id)
  if (!v) return false
  const ok = postCash({ treasury: v.treasury, amount: v.type === "payment" ? -v.amount : v.amount, ref: v.id, label: { en: v.reason.en.toLowerCase(), ar: v.reason.ar } })
  if (!ok) return false
  saveVoucher({ ...v, status: v.type === "payment" ? "paid" : "done", approvedBy: TREASURER, note })
  postVoucher({ id: v.id, type: v.type, amount: v.amount, treasury: v.treasury, reason: v.reason, by: v.askedBy, approvedBy: TREASURER })
  return true
}

/** Reject: back to whoever asked, with the reason. */
export function rejectVoucher(id: string, reason: Bi) {
  const v = vouchersOf(store.read()).find((x) => x.id === id)
  if (!v) return
  saveVoucher({ ...v, status: "rejected", approvedBy: TREASURER, rejectReason: reason })
}

/* ------------------------------------------------------------------ deposits */

function saveDeposit(d: Deposit, isNew: boolean) {
  const s = store.read()
  if (isNew) return store.commit({ ...s, addedDeposits: [d, ...s.addedDeposits], seq: { ...s.seq, dp: s.seq.dp + 1 } })
  const added = s.addedDeposits.some((x) => x.id === d.id)
  store.commit({ ...s, addedDeposits: added ? s.addedDeposits.map((x) => (x.id === d.id ? d : x)) : s.addedDeposits, deposits: added ? s.deposits : { ...s.deposits, [d.id]: d } })
}

/** Record a deposit: the cash leaves the treasury now and shows "in transit" until the bank's reference confirms it.
 * Without a due deposit, a new one is made for the amount given. Returns null when the treasury has no open shift. */
export function recordDeposit(o: { id?: string; from: TreasuryId; amount: number; bank: BankId; slipNo: string; slipPhoto?: string }) {
  const s = store.read()
  const existing = o.id ? depositsOf(s).find((x) => x.id === o.id) : undefined
  const id = existing?.id ?? dp(s.seq.dp)
  const ok = postCash({ treasury: o.from, amount: -o.amount, ref: id, label: { en: `deposit to ${bank(o.bank).short.en}`, ar: `إيداع في ${bank(o.bank).short.ar}` } })
  if (!ok) return null
  saveDeposit({ ...existing, id, day: TODAY, from: o.from, amount: round2(o.amount), bank: o.bank, slipNo: o.slipNo, slipPhoto: o.slipPhoto, status: "inTransit", courierAt: clock(), dueBy: undefined }, !existing)
  return id
}

/** The bank's reference arrived: the deposit is confirmed. */
export function confirmDeposit(id: string, bankRef: string) {
  const d = depositsOf(store.read()).find((x) => x.id === id)
  if (!d) return
  saveDeposit({ ...d, status: "confirmed", bankRef }, false)
  // v15.1: confirmed by the bank → Dr Al Rajhi · Cr the treasury's cash.
  postDeposit({ id: d.id, amount: d.amount, from: d.from, bankRef, by: TREASURER })
}

/* ------------------------------------------------------------------ custody */

/** Where a custody stands today: settled, overdue (past its date), due (by the end of this week), or open. */
export function custodyStatus(c: Custody): CustodyStatus {
  if (c.settled) return "settled"
  if (c.due && c.due < TODAY) return "overdue"
  if (c.due && c.due <= WEEK_END) return "due"
  return "open"
}
export const daysLate = (c: Custody) => (c.due ? Math.round((Date.parse(TODAY) - Date.parse(c.due)) / 86_400_000) : 0)

function saveCustody(c: Custody) {
  const s = store.read()
  const added = s.addedCustody.some((x) => x.id === c.id)
  store.commit({ ...s, addedCustody: added ? s.addedCustody.map((x) => (x.id === c.id ? c : x)) : s.addedCustody, custody: added ? s.custody : { ...s.custody, [c.id]: c } })
}

/** Give custody: the cash leaves the treasury now. Returns null when that treasury has no open shift. */
export function giveCustody(o: { person: PersonId; amount: number; purpose: Bi; due: string; from: TreasuryId }) {
  const s = store.read()
  const id = cu(s.seq.cu)
  const ok = postCash({ treasury: o.from, amount: -o.amount, ref: id, label: { en: `custody · ${who(o.person).first.en}`, ar: `عهدة · ${who(o.person).first.ar}` } })
  if (!ok) return null
  const c: Custody = { id, person: o.person, purpose: o.purpose, given: TODAY, amount: round2(o.amount), spent: 0, receipts: 0, due: o.due, from: o.from }
  const next = store.read()
  store.commit({ ...next, addedCustody: [c, ...next.addedCustody], seq: { ...next.seq, cu: next.seq.cu + 1 } })
  postCustodyGiven({ id, amount: c.amount, from: o.from, person: who(o.person).name, by: TREASURER })
  return id
}

/** Settle: the receipts close it; what's left comes back in cash (into the treasury) or stays with them for another week. */
export function settleCustody(id: string, left: "returned" | "keep", note?: Bi) {
  const c = custodyOf(store.read()).find((x) => x.id === id)
  if (!c) return false
  const rest = custodyLeft(c.amount, c.spent)
  if (left === "returned") {
    if (rest > 0 && !postCash({ treasury: c.from, amount: rest, ref: c.id, label: { en: `custody returned · ${who(c.person).first.en}`, ar: `عهدة رجعت · ${who(c.person).first.ar}` } })) return false
    saveCustody({ ...c, settled: TODAY, note })
    postCustodySettled({ id: c.id, spent: c.spent, returned: rest, from: c.from, person: who(c.person).name, by: TREASURER })
  } else {
    // The receipts are settled; the rest carries on as the same custody, due a week from today.
    const due = new Date(Date.parse(TODAY) + 7 * 86_400_000).toISOString().slice(0, 10)
    saveCustody({ ...c, amount: rest, spent: 0, receipts: 0, given: TODAY, due, receiptsUploaded: false, note })
    if (c.spent > 0) postCustodySettled({ id: c.id, spent: c.spent, returned: 0, from: c.from, person: who(c.person).name, by: TREASURER })
  }
  return true
}

/** Remind: an SMS asks them to settle (logged, nothing else changes). */
export const remindCustody = (id: string) => id

/**
 * Home visit cash (Appointments v13.0): the fee a nurse or therapist collects in cash goes into their custody (no cash
 * leaves the treasury). It adds to their open "Home visit cash" custody, or opens one due tomorrow; settling it as
 * "returned" brings the cash into the treasury like any custody.
 */
export function collectIntoCustody(o: { person: PersonId; amount: number; from?: TreasuryId; note?: Bi }) {
  const s = store.read()
  const purpose: Bi = { en: "Home visit cash", ar: "كاش الزيارات المنزلية" }
  const open = custodyOf(s).find((c) => c.person === o.person && !c.settled && c.purpose.en === purpose.en)
  if (open) {
    saveCustody({ ...open, amount: round2(open.amount + o.amount), note: o.note ?? open.note })
    postHomeVisitCash({ id: open.id, amount: o.amount, person: who(o.person).name })
    return open.id
  }
  const id = cu(s.seq.cu)
  const due = new Date(Date.parse(TODAY) + 86_400_000).toISOString().slice(0, 10)
  const c: Custody = { id, person: o.person, purpose, given: TODAY, amount: round2(o.amount), spent: 0, receipts: 0, due, from: o.from ?? "main", note: o.note }
  store.commit({ ...s, addedCustody: [c, ...s.addedCustody], seq: { ...s.seq, cu: s.seq.cu + 1 } })
  postHomeVisitCash({ id, amount: o.amount, person: who(o.person).name })
  return id
}
