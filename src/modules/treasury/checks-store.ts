"use client"

import type { Bi } from "@/lib/mock/bi"
import { NOW, TODAY_INVOICES, type TodayInvoice } from "./data"
import { isModuleEnabled } from "@/lib/modules"
import { routeRequest, type LimitRequest } from "@/lib/approval-limits"
import { PAYMENT_TREASURY, type PersonId, type TreasuryId } from "./data"
import { NEXT_REQUEST, REQUEST_FIGURES, REQUESTS, TERMINALS, type RequestType, type Resolution, type TerminalMatch, type TreasuryRequest } from "./checks-data"
import { clock, merged, sessionStore } from "./kit"
import { round2 } from "./rules"
import { postDiscount } from "./ledger/posting"

/**
 * Treasury checks store: card machine matches and the discount / cancel / reprint requests decided here, with this
 * session's decisions. Overview and the frame read the contract at the bottom (request figures, discounts given,
 * invoice changes).
 */

type State = {
  terminals: Record<string, TerminalMatch>
  requests: Record<string, TreasuryRequest>
  /** Decision notes ("Your note"), by request id. */
  notes: Record<string, Bi>
  lastMatch: string | null
  /** v12.1: requests raised this session in Billing and Sales. */
  added: TreasuryRequest[]
  seq: typeof NEXT_REQUEST
}
const EMPTY: State = { terminals: {}, requests: {}, notes: {}, lastMatch: null, added: [], seq: NEXT_REQUEST }
const store = sessionStore<State>("ms.treasury.checks", EMPTY)

const terminalsOf = merged<State, TerminalMatch>(TERMINALS, (x) => x.id, (s) => s.terminals, () => [])
const requestsOf = merged<State, TreasuryRequest>(REQUESTS, (x) => x.id, (s) => s.requests, (s) => s.added ?? [])

export const useTerminals = () => store.useSlice(terminalsOf)
export const useLastMatch = () => store.useSlice((s) => s.lastMatch)
export const useRequests = () => store.useSlice(requestsOf)

/** A terminal's difference: bank − system (−120 when the bank has a payment fewer). An explained difference counts as matched. */
export const termDiff = (t: TerminalMatch) => (t.resolution && t.resolution !== "askBank" ? 0 : round2(t.bank.total - t.system.total))
export const isMatched = (t: TerminalMatch) => termDiff(t) === 0

/* ------------------------------------------------------------------ actions */

/** Check a difference: Declined at the machine / Charged twice explain it (matched again); Ask the bank keeps it open. */
export function resolveDifference(id: string, resolution: Resolution) {
  const s = store.read()
  const t = terminalsOf(s).find((x) => x.id === id)
  if (!t) return
  store.commit({ ...s, terminals: { ...s.terminals, [id]: { ...t, resolution } } })
}

/** Match now: pulls the latest settlement file (the last-match time moves to now). */
export function matchNow() {
  const s = store.read()
  const at = clock()
  store.commit({ ...s, lastMatch: at })
  return at
}

function decide(id: string, patch: Partial<TreasuryRequest>, note?: Bi) {
  const s = store.read()
  const r = requestsOf(s).find((x) => x.id === id)
  if (!r) return
  store.commit({ ...s, requests: { ...s.requests, [id]: { ...r, ...patch } }, notes: note ? { ...s.notes, [id]: note } : s.notes })
}
/** Approve (a discount within the treasurer's limit, or a receipt cancellation). A cancelled receipt stays in the log. */
export function approveRequest(id: string, note?: Bi) {
  decide(id, { status: "approved", decidedBy: "abdullah", decidedAt: clock() }, note)
  // v15.1: an approved discount → Dr discounts given · Cr patients owe us.
  const r = requestsOf(store.read()).find((x) => x.id === id)
  if (r?.type === "discount" && r.amount) postDiscount({ id: r.id, amount: Math.abs(r.amount), target: r.target, by: "abdullah" })
}
export const rejectRequest = (id: string, note?: Bi) => decide(id, { status: "rejected", decidedBy: "abdullah", decidedAt: clock() }, note)
/** Over the treasurer's 15% limit: sent on to the finance manager (it leaves the treasurer's queue). */
export const forwardRequest = (id: string, note?: Bi) => decide(id, { status: "forwarded", decidedAt: clock() }, note)

/* ------------------------------------------------------------------ figures */

const seedDone = REQUESTS.filter((r) => r.status === "approved" || r.status === "rejected").length
const seedRejected = REQUESTS.filter((r) => r.status === "rejected").length
/** Whole hours since a time today ("oldest 1 h"). */
export const hoursSince = (at: string, now = NOW) => {
  const m = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
  return Math.max(0, Math.floor((m(now) - m(at)) / 60))
}

/** Requests KPIs: discounts and cancellations waiting (count, amount, oldest), reprints, done today. */
export function useRequestKpis() {
  const list = useRequests()
  const waiting = list.filter((r) => r.status === "waiting")
  const disc = waiting.filter((r) => r.type === "discount")
  const canc = waiting.filter((r) => r.type === "cancelReceipt")
  const done = list.filter((r) => r.status === "approved" || r.status === "rejected" || r.status === "forwarded")
  const rejected = list.filter((r) => r.status === "rejected")
  const oldest = disc.length ? disc.reduce((a, r) => (r.at < a ? r.at : a), disc[0].at) : null
  return {
    discounts: { count: disc.length, amount: round2(disc.reduce((n, r) => n + Math.abs(r.amount ?? 0), 0)), oldestHours: oldest ? hoursSince(oldest) : 0 },
    cancellations: { count: canc.length, amount: round2(canc.reduce((n, r) => n + (r.amount ?? 0), 0)) },
    reprints: REQUEST_FIGURES.reprintsToday,
    done: REQUEST_FIGURES.doneToday + done.length - seedDone,
    rejected: REQUEST_FIGURES.rejectedToday + rejected.length - seedRejected,
  }
}

/* ------------------------------------------------------------------ contract (Overview, frame) */

/** Requests waiting for the treasurer (tab count "Requests 5", Overview's "Requests to approve"). */
export function useRequestFigures(): { waiting: number; discounts: number; cancellations: number } {
  const waiting = useRequests().filter((r) => r.status === "waiting")
  return { waiting: waiting.length, discounts: waiting.filter((r) => r.type === "discount").length, cancellations: waiting.filter((r) => r.type === "cancelReceipt").length }
}

const DISCOUNTS_SEED = { amount: 3480, invoices: 12 }
const todayInvoice = (no: string) => TODAY_INVOICES.some((i) => i.no === no)
/** Overview › Discounts given: the day's figure plus discounts approved here; "1 waiting" = a discount asked on an invoice listed today. */
export function useDiscountsToday(): { amount: number; invoices: number; waiting: number } {
  const list = useRequests()
  const fresh = list.filter((r) => r.type === "discount" && r.status === "approved" && !REQUESTS.some((x) => x.id === r.id && x.status === "approved"))
  return {
    amount: round2(DISCOUNTS_SEED.amount + fresh.reduce((n, r) => n + Math.abs(r.amount ?? 0), 0)),
    invoices: DISCOUNTS_SEED.invoices + fresh.length,
    waiting: list.filter((r) => r.type === "discount" && r.status === "waiting" && todayInvoice(r.target)).length,
  }
}

/** Overview › Today's invoices: an approved discount lowers what's left; a rejected one leaves it unpaid, no discount. */
export function useInvoiceOverrides(): Record<string, Partial<TodayInvoice>> {
  const list = useRequests()
  const out: Record<string, Partial<TodayInvoice>> = {}
  for (const r of list) {
    if (r.type !== "discount" || r.status === "waiting" || !todayInvoice(r.target)) continue
    const inv = TODAY_INVOICES.find((i) => i.no === r.target)!
    if (r.status === "approved") out[r.target] = { discounted: true, left: round2(inv.total - inv.paid + (r.amount ?? 0)), state: "unpaid" }
    else if (r.status === "rejected") out[r.target] = { discounted: false, state: "unpaid" }
  }
  return out
}

/* ------------------------------------------------------------------ v12.1 · raising requests (Billing and Sales) */

const PREFIX: Record<RequestType, string> = { discount: "DR", cancelReceipt: "CR", reprint: "RP" }
const LIMIT_OF: Record<RequestType, LimitRequest> = { discount: "discount", cancelReceipt: "cancelReceipt", reprint: "reprint" }

export type RaiseResult = {
  id: string
  /**
   * Who decides it: `cashier` = within the cashier's own limit (no approval: a discount up to 5%, a 1st or 2nd copy),
   * `treasurer` = waits in Treasury › Requests, `branchManager` / `financeManager` = goes to them.
   */
  to: "cashier" | "treasurer" | "branchManager" | "financeManager"
}

/**
 * Raise a discount, cancel-receipt or reprint request from Billing or Sales. It routes to the lowest role whose approval
 * limit covers it (Settings › Approval limits). With Treasury hidden for the branch, the treasurer's part goes to the
 * branch manager, and nothing else changes. The request is logged either way (it shows in Treasury › Requests).
 */
export function raiseRequest(o: {
  type: RequestType
  source: "billing" | "sales"
  target: string
  targetTotal?: number
  patient: Bi
  /** Discount: the % (or the fixed SAR, as `fixed`); the computed amount goes in `amount` (negative). */
  pct?: number
  fixed?: number
  amount?: number
  method?: "cash" | "mada"
  reason: Bi
  askedBy: PersonId
  copy?: number
  treasury?: TreasuryId
}): RaiseResult {
  const s = store.read()
  const n = s.seq[o.type]
  const id = `${PREFIX[o.type]}-2612-${String(n).padStart(3, "0")}`
  const value =
    o.type === "discount" ? (o.pct ?? (o.fixed && o.targetTotal ? Math.round((o.fixed / o.targetTotal) * 1000) / 10 : 100)) : o.type === "reprint" ? (o.copy ?? 2) : 1
  const role = routeRequest(LIMIT_OF[o.type], value, { treasury: isModuleEnabled("treasury") })
  const base = {
    id,
    type: o.type,
    pct: o.pct,
    fixed: o.fixed,
    target: o.target,
    targetTotal: o.targetTotal,
    patient: o.patient,
    amount: o.amount,
    method: o.method,
    reason: o.reason,
    askedBy: o.askedBy,
    at: clock(),
    copy: o.copy,
    treasury: o.treasury ?? PAYMENT_TREASURY[o.source],
    source: o.source,
  }
  const r: TreasuryRequest =
    role === "cashier"
      ? { ...base, status: o.type === "reprint" ? "logged" : "approved", decidedAt: base.at }
      : role === "treasurer"
        ? { ...base, status: "waiting" }
        : { ...base, status: "forwarded", route: role, decidedAt: base.at }
  store.commit({ ...s, added: [r, ...(s.added ?? [])], seq: { ...s.seq, [o.type]: n + 1 } })
  return { id, to: role }
}

/** Requests about one invoice or receipt (Billing invoice page, Sales order page): the latest first. */
export const useRequestsFor = (target: string) => useRequests().filter((r) => r.target === target)
/** How many copies of a document were printed after the original (reprints logged or asked). */
export const useCopies = (target: string) => useRequestsFor(target).filter((r) => r.type === "reprint").length
