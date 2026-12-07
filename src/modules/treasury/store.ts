"use client"

import type { Bi } from "@/lib/mock/bi"
import { isModuleEnabled } from "@/lib/modules"
import { COLLECTED, NEXT_SHIFT, PAYMENT_TREASURY, SHIFTS, TREASURER, shiftExpected, treasury, type PersonId, type Shift, type TreasuryId } from "./data"
import { clock, merged, sessionStore } from "./kit"
import { countedFrom, round2, type Method, type NoteCount, type ShortfallDecision } from "./rules"
import { postHandover, postInvoicePayment, postSale } from "./ledger/posting"

/**
 * Treasury shifts and movements. Every cash payment taken in Billing or Sales posts a movement into the open shift of
 * that desk's treasury (Billing → Counter 1, Sales → Pharmacy counter), so the drawer's expected cash, the Overview's
 * money row and Collected by method move together. Card payments post too (they count in "mada and cards").
 */

export type MoveSource = "billing" | "sales" | "pharmacy"
export type Movement = {
  id: string
  shift: string
  treasury: TreasuryId
  source: MoveSource
  method: Method
  amount: number
  ref: string
  by?: Bi
  at: string
}

type State = {
  shifts: Record<string, Shift>
  added: Shift[]
  moves: Movement[]
  /** Accepted handovers move the counted cash into the main treasury. */
  toMain: number
  seq: { shift: number; move: number }
}
const EMPTY: State = { shifts: {}, added: [], moves: [], toMain: 0, seq: { shift: NEXT_SHIFT, move: 1 } }
const store = sessionStore<State>("ms.treasury.session", EMPTY)

const baseOf = merged<State, Shift>(SHIFTS, (x) => x.id, (s) => s.shifts, (s) => s.added)

/** Shifts with this session's movements applied: cash goes to sales / invoices, cards to "mada and cards". */
let viewCache: { s: State; list: Shift[] } | null = null
function shiftsOf(s: State): Shift[] {
  if (viewCache?.s === s) return viewCache.list
  const list = baseOf(s).map((sh) => {
    const mine = s.moves.filter((m) => m.shift === sh.id)
    let out = sh
    if (mine.length) {
      const cash = mine.filter((m) => m.method === "cash")
      const cards = mine.filter((m) => m.method !== "cash" && m.method !== "transfer")
      const sum = (l: Movement[]) => round2(l.reduce((n, m) => n + m.amount, 0))
      const sales = cash.filter((m) => m.source !== "billing")
      const inv = cash.filter((m) => m.source === "billing")
      out = {
        ...sh,
        sales: { amount: round2(sh.sales.amount + sum(sales)), count: sh.sales.count + sales.length },
        invoices: { amount: round2(sh.invoices.amount + sum(inv)), count: sh.invoices.count + inv.length },
        cards: { ...sh.cards, amount: round2(sh.cards.amount + sum(cards)), count: sh.cards.count + cards.length },
        lastSale: mine[0].at,
      }
    }
    if (sh.treasury === "main" && sh.status === "open" && s.toMain) out = { ...out, receipts: { amount: round2(out.receipts.amount + s.toMain), count: out.receipts.count + 1 } }
    return out
  })
  viewCache = { s, list }
  return list
}

export const useShifts = () => store.useSlice(shiftsOf)
export const useShift = (id: string) => useShifts().find((s) => s.id === id)
export const useMoves = () => store.useSlice((s) => s.moves)
export const useNextShiftNo = () => store.useSlice((s) => shiftNo(s.seq.shift))
const shiftNo = (n: number) => `SH-2612-${String(n).padStart(3, "0")}`

/** The open shift of a treasury (at most one). */
export const openShiftOf = (list: Shift[], t: TreasuryId) => list.find((s) => s.treasury === t && (s.status === "open" || s.status === "returned"))

/** Collected today by method: the design's figures plus this session's payments. */
export function useCollected() {
  const moves = useMoves()
  const add = (ms: Method[]) => {
    const l = moves.filter((m) => ms.includes(m.method))
    return { amount: round2(l.reduce((n, m) => n + m.amount, 0)), count: l.length }
  }
  const plus = (a: { amount: number; count: number }, b: { amount: number; count: number }) => ({ amount: round2(a.amount + b.amount), count: a.count + b.count })
  return {
    cash: plus(COLLECTED.cash, add(["cash"])),
    mada: plus(COLLECTED.mada, add(["mada"])),
    cards: plus(COLLECTED.cards, add(["card", "applePay"])),
    transfer: plus(COLLECTED.transfer, add(["transfer"])),
  }
}

const read = () => shiftsOf(store.read())
function save(sh: Shift, extra: Partial<State> = {}) {
  const s = store.read()
  const isAdded = s.added.some((x) => x.id === sh.id)
  store.commit({
    ...s,
    ...extra,
    added: isAdded ? s.added.map((x) => (x.id === sh.id ? sh : x)) : s.added,
    shifts: isAdded ? s.shifts : { ...s.shifts, [sh.id]: sh },
  })
}
/** The stored record (without movements applied), for edits. */
const rawShift = (id: string) => baseOf(store.read()).find((x) => x.id === id)

/* ------------------------------------------------------------------ posting from Billing and Sales */

/**
 * Billing and Sales call this for every payment they take. Nothing happens when Treasury is off for the branch, or when
 * the desk's treasury has no open shift: the payment itself is still recorded in Billing / Sales.
 */
export function postPayment(p: { source: MoveSource; method: Method; amount: number; ref: string; by?: Bi }) {
  if (!isModuleEnabled("treasury") || !p.amount) return null
  const s = store.read()
  const t = PAYMENT_TREASURY[p.source]
  const sh = openShiftOf(shiftsOf(s), t)
  // v15.1: the sale or invoice payment posts to the general ledger whether or not the drawer has an open shift.
  const post = { ref: p.ref, method: p.method, amount: p.amount, treasury: t, by: sh?.cashier }
  if (p.source === "billing") postInvoicePayment(post)
  else postSale(post)
  if (!sh) return null
  const m: Movement = { id: `MV-${s.seq.move}`, shift: sh.id, treasury: t, source: p.source, method: p.method, amount: round2(p.amount), ref: p.ref, by: p.by, at: clock() }
  store.commit({ ...s, moves: [m, ...s.moves], seq: { ...s.seq, move: s.seq.move + 1 } })
  return sh.id
}

/* ------------------------------------------------------------------ shift actions */

/** Open a shift: the float comes out of the main treasury (a transfer), counted with the cashier. */
export function openShift(o: { treasury: TreasuryId; cashier: PersonId; float: number }) {
  const s = store.read()
  const id = shiftNo(s.seq.shift)
  const sh: Shift = {
    id,
    treasury: o.treasury,
    cashier: o.cashier,
    openedAt: clock(),
    float: o.float,
    floatBy: TREASURER,
    sales: { amount: 0, count: 0 },
    invoices: { amount: 0, count: 0 },
    receipts: { amount: 0, count: 0 },
    paidOut: [],
    cards: { amount: 0, count: 0, matches: true },
    status: "open",
  }
  store.commit({ ...s, added: [sh, ...s.added], toMain: s.toMain - o.float, seq: { ...s.seq, shift: s.seq.shift + 1 } })
  return id
}

/** Count and hand over: the drawer is counted by note and goes to the treasurer for review. */
export function handOver(id: string, byNote: NoteCount[], note: Bi | undefined) {
  const sh = rawShift(id)
  const view = read().find((x) => x.id === id)
  if (!sh || !view) return
  // Keep the movements' effect on the stored record, so the handover keeps its numbers after posting stops.
  save({ ...sh, sales: view.sales, invoices: view.invoices, cards: view.cards, counted: { byNote, at: clock(), by: sh.cashier }, note, status: "handedOver", handedAt: clock() })
  const s = store.read()
  store.commit({ ...s, moves: s.moves.filter((m) => m.shift !== id) })
}

/** Accept: the counted cash moves to the main treasury; a shortfall is charged, written off or looked into. */
export function acceptHandover(id: string, decision: ShortfallDecision | undefined, note: Bi | undefined) {
  const sh = rawShift(id)
  if (!sh || !sh.counted) return
  const counted = countedFrom(sh.counted.byNote)
  const expected = shiftExpected(read().find((x) => x.id === id) ?? sh)
  const s = store.read()
  save({ ...sh, status: "accepted", accepted: { by: TREASURER, at: clock() }, decision, reviewNote: note }, { toMain: s.toMain + counted })
  // v15.1: Dr 1101 counted · Cr 1102 expected · the difference to cash over / short.
  postHandover({ shift: id, treasury: sh.treasury, counted, expected, by: TREASURER, label: treasury(sh.treasury).name })
  return counted
}

/** Return to cashier: the shift goes back with what to fix (and an SMS when asked). */
export function returnHandover(id: string, fix: Bi) {
  const sh = rawShift(id)
  if (!sh) return
  save({ ...sh, status: "returned", returnNote: fix })
}

/* ------------------------------------------------------------------ cash in and out of a treasury */

/**
 * Cash that enters or leaves a treasury outside a sale (vouchers paid or received, deposits to the bank, custody given or
 * returned, refunds). It lands on that treasury's open shift: money out joins "Paid out", money in joins "Cash receipts",
 * so the expected cash and the Overview's cash in treasuries follow. Returns false when the treasury has no open shift.
 */
export function postCash(o: { treasury: TreasuryId; amount: number; ref: string; label: Bi }) {
  if (!o.amount) return false
  const sh = openShiftOf(read(), o.treasury)
  const raw = sh && rawShift(sh.id)
  if (!raw) return false
  if (o.amount < 0) save({ ...raw, paidOut: [...raw.paidOut, { ref: o.ref, label: o.label, amount: round2(-o.amount) }] })
  else save({ ...raw, receipts: { amount: round2(raw.receipts.amount + o.amount), count: raw.receipts.count + 1 } })
  return true
}

/** The treasurer's own note on a shift (Handover › Add your note). */
export function saveReviewNote(id: string, note: Bi) {
  const sh = rawShift(id)
  if (sh) save({ ...sh, reviewNote: note })
}

/* ------------------------------------------------------------------ v12.1 · cashier and shift of a desk */

/**
 * Who is taking money at a desk right now: the open shift of its treasury (Billing → Counter 1, Sales → Pharmacy counter).
 * Every sale and payment stores both ("Cashier Noura Al-Harbi · shift SH-2612-031"). Undefined when Treasury is off for
 * the branch or the drawer has no open shift; the payment is still recorded.
 */
export function cashierOf(source: MoveSource): { cashier: PersonId; shift: string } | undefined {
  if (!isModuleEnabled("treasury")) return undefined
  const sh = openShiftOf(read(), PAYMENT_TREASURY[source])
  return sh ? { cashier: sh.cashier, shift: sh.id } : undefined
}
export function useCashierOf(source: MoveSource) {
  const list = useShifts()
  if (!isModuleEnabled("treasury")) return undefined
  const sh = openShiftOf(list, PAYMENT_TREASURY[source])
  return sh ? { cashier: sh.cashier, shift: sh.id } : undefined
}
