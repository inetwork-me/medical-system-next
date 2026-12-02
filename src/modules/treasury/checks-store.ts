"use client"

import type { Bi } from "@/lib/mock/bi"
import { NOW, TODAY_INVOICES, type TodayInvoice } from "./data"
import { REQUEST_FIGURES, REQUESTS, TERMINALS, type Resolution, type TerminalMatch, type TreasuryRequest } from "./checks-data"
import { clock, merged, sessionStore } from "./kit"
import { round2 } from "./rules"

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
}
const EMPTY: State = { terminals: {}, requests: {}, notes: {}, lastMatch: null }
const store = sessionStore<State>("ms.treasury.checks", EMPTY)

const terminalsOf = merged<State, TerminalMatch>(TERMINALS, (x) => x.id, (s) => s.terminals, () => [])
const requestsOf = merged<State, TreasuryRequest>(REQUESTS, (x) => x.id, (s) => s.requests, () => [])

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
export const approveRequest = (id: string, note?: Bi) => decide(id, { status: "approved", decidedBy: "abdullah", decidedAt: clock() }, note)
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
