"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"

import { getProducts as getStockProducts, takeStock, returnStock } from "@/modules/stock/store"
import { saleLineBatch } from "@/modules/stock/rules"
import { cashierOf, postPayment } from "@/modules/treasury/store"
import {
  ACCOUNTS,
  CUSTOMERS,
  HOME_BRANCH,
  LOYALTY,
  NEXT_CREDIT_NOTE,
  NEXT_QUOTE,
  NEXT_RECEIPT,
  NEXT_SO,
  OFFERS,
  OPEN_CART,
  ORDERS,
  PLANS,
  PRESCRIPTIONS,
  SALES_TODAY,
  SUBSCRIPTIONS,
  BRANCH_CODE,
  type Account,
  type CartLine,
  type Customer,
  type Offer,
  type Order,
  type EndReason,
  type Plan,
  type PriceItem,
  type Quote,
  type RegisterEntry,
  type Rx,
  type Subscription,
} from "./data"
import { addDays, addMonths, dispenseSplit, pointsValue, rxLinePrice, underList } from "./rules"

/**
 * Sales session store: the design's records with this session's changes (sales, held sales, returns, dispensing, orders,
 * refills, quotes, accounts, offers and plans), kept in sessionStorage like the other module stores. Stock moves go
 * through the Stock store (sale · dispense · return), so both modules read one stock.
 */

/** A discount on the sale: taken off now (within the cashier's 5%), or asked for (`requestId`, the cart waits on Hold). */
export type CartDiscount = { amount: number; pct?: number; requestId?: string }
export type Held = { id: string; customerId: string | null; lines: CartLine[]; at: string; discount?: CartDiscount }
type State = {
  cart: { customerId: string | null; lines: CartLine[]; discount?: CartDiscount }
  held: Held[]
  points: Record<string, number>
  rx: Record<string, Rx>
  register: RegisterEntry[]
  orders: Record<string, Order>
  addedOrders: Order[]
  subs: Record<string, Subscription>
  accounts: Record<string, Account>
  addedAccounts: Account[]
  offers: Record<string, Offer>
  addedOffers: Offer[]
  addedPlans: Plan[]
  /** v12.3: edits to plans (seed or added), plans deleted (no subscribers), and subscribers added. */
  planEdits: Record<string, Plan>
  deletedPlans: string[]
  addedSubs: Subscription[]
  /** v12.4: accounts deleted (no quotes, orders or balance). */
  deletedAccounts: string[]
  loyalty: { earnPerSar: number; pointsPerSar: number }
  /** Today's sales added this session (counter + dispensing), for the overview. */
  soldToday: number
  receiptsToday: number
  /** v12.1: approved receipt cancellations whose stock already came back (so it never runs twice). */
  cancelApplied: string[]
  seq: { receipt: number; creditNote: number; so: number; quote: number; held: number }
}

const KEY = "ms.sales.session"
const EMPTY: State = {
  cart: { customerId: OPEN_CART.customerId ?? null, lines: OPEN_CART.lines },
  held: [],
  points: {},
  rx: {},
  register: [],
  orders: {},
  addedOrders: [],
  subs: {},
  accounts: {},
  addedAccounts: [],
  offers: {},
  addedOffers: [],
  addedPlans: [],
  planEdits: {},
  deletedPlans: [],
  addedSubs: [],
  deletedAccounts: [],
  loyalty: { earnPerSar: LOYALTY.earnPerSar, pointsPerSar: LOYALTY.pointsPerSar },
  soldToday: 0,
  receiptsToday: 0,
  cancelApplied: [],
  seq: { receipt: NEXT_RECEIPT, creditNote: NEXT_CREDIT_NOTE, so: NEXT_SO, quote: NEXT_QUOTE, held: 1 },
}
let state: State = EMPTY
let loaded = false
const listeners = new Set<() => void>()

function load() {
  if (loaded || typeof window === "undefined") return
  loaded = true
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) state = { ...EMPTY, ...(JSON.parse(raw) as Partial<State>) }
  } catch {}
}
function commit(next: State) {
  state = next
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {}
  for (const l of listeners) l()
}
function subscribe(l: () => void) {
  load()
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const read = () => {
  load()
  return state
}
const serverState = () => EMPTY

function merged<T>(base: T[], key: (x: T) => string, pick: (s: State) => Record<string, T>, extra: (s: State) => T[]) {
  let cache: { s: State; list: T[] } | null = null
  return (s: State) => {
    if (cache?.s === s) return cache.list
    const edits = pick(s)
    const list = [...extra(s), ...base].map((x) => edits[key(x)] ?? x)
    cache = { s, list }
    return list
  }
}
const rxOf = merged(PRESCRIPTIONS, (x) => x.id, (s) => s.rx, () => [])
const ordersOf = merged(ORDERS, (x) => x.id, (s) => s.orders, (s) => s.addedOrders)
const subsOf = merged(SUBSCRIPTIONS, (x) => x.id, (s) => s.subs, (s) => s.addedSubs ?? [])
const allAccountsOf = merged(ACCOUNTS, (x) => x.id, (s) => s.accounts, (s) => s.addedAccounts)
let accountsCache: { s: State; list: Account[] } | null = null
/** Accounts with this session's edits; deleted accounts are gone. */
function accountsOf(s: State) {
  if (accountsCache?.s === s) return accountsCache.list
  const gone = new Set(s.deletedAccounts ?? [])
  const list = allAccountsOf(s).filter((a) => !gone.has(a.id))
  accountsCache = { s, list }
  return list
}
const offersOf = merged(OFFERS, (x) => x.id, (s) => s.offers, (s) => s.addedOffers)
const allPlansOf = merged(PLANS, (x) => x.id, (s) => s.planEdits ?? {}, (s) => [...s.addedPlans].reverse())
let plansCache: { s: State; list: Plan[] } | null = null
/** Plans with this session's edits; deleted plans are gone. Ended plans stay in the list (reports, old orders). */
function plansOf(s: State) {
  if (plansCache?.s === s) return plansCache.list
  const gone = new Set(s.deletedPlans ?? [])
  const list = allPlansOf(s).filter((p) => !gone.has(p.id))
  plansCache = { s, list }
  return list
}
let custCache: { s: State; list: Customer[] } | null = null
function customersOf(s: State) {
  if (custCache?.s === s) return custCache.list
  const list = CUSTOMERS.map((c) => (s.points[c.id] === undefined ? c : { ...c, points: s.points[c.id] }))
  custCache = { s, list }
  return list
}

function useSlice<T>(select: (s: State) => T): T {
  const snap = React.useSyncExternalStore(subscribe, read, serverState)
  return select(snap)
}

export const useCart = () => useSlice((s) => s.cart)
export const useHeld = () => useSlice((s) => s.held)
export const useCustomers = () => useSlice(customersOf)
export const usePrescriptions = () => useSlice(rxOf)
export const usePrescription = (id: string) => usePrescriptions().find((r) => r.id === id)
export const useRegister = () => useSlice((s) => s.register)
export const useOrders = () => useSlice(ordersOf)
export const useOrder = (id: string) => useOrders().find((o) => o.id === id)
export const useSubscriptions = () => useSlice(subsOf)
export const useSubscription = (id: string) => useSubscriptions().find((x) => x.id === id)
export const useAccounts = () => useSlice(accountsOf)
export const useAccount = (id: string) => useAccounts().find((a) => a.id === id)
export const useOffers = () => useSlice(offersOf)
export const usePlans = () => useSlice(plansOf)
export const useLoyalty = () => useSlice((s) => s.loyalty)
export const useSessionSales = () => useSlice((s) => ({ sold: s.soldToday, receipts: s.receiptsToday }))
/** Next numbers, for dialogs that name what they will create ("Refill ordered · SO-2611-0415"). */
export const useSeq = () => useSlice((s) => s.seq)

const now = () => new Date().toTimeString().slice(0, 5)
const stamp = () => `${SALES_TODAY}T${now()}`
const so = (n: number) => `SO-2611-${String(n).padStart(4, "0")}`

/* ------------------------------------------------------------------ counter */

export function setCartCustomer(customerId: string | null) {
  load()
  commit({ ...state, cart: { ...state.cart, customerId } })
}
export function setCartQty(productId: string, qty: number) {
  load()
  const lines = state.cart.lines.some((l) => l.productId === productId)
    ? state.cart.lines.map((l) => (l.productId === productId ? { ...l, qty } : l)).filter((l) => l.qty > 0)
    : qty > 0
      ? [...state.cart.lines, { productId, qty }]
      : state.cart.lines
  commit({ ...state, cart: { ...state.cart, lines } })
}
export function addToCart(productId: string) {
  load()
  const cur = state.cart.lines.find((l) => l.productId === productId)?.qty ?? 0
  setCartQty(productId, cur + 1)
}
/** A discount within the cashier's limit, taken off the sale now (or cleared with `undefined`). */
export function setCartDiscount(d: CartDiscount | undefined) {
  load()
  commit({ ...state, cart: { ...state.cart, discount: d } })
}
/**
 * Hold: the sale is parked under Held sales and the counter is cleared for the next customer. With a discount request
 * (over the cashier's limit) the held sale carries it, and the discount applies when it's resumed after approval.
 */
export function holdCart(discount?: CartDiscount) {
  load()
  const h: Held = { id: `H-${state.seq.held}`, customerId: state.cart.customerId, lines: state.cart.lines, at: now(), discount: discount ?? state.cart.discount }
  commit({ ...state, held: [h, ...state.held], cart: { customerId: null, lines: [] }, seq: { ...state.seq, held: state.seq.held + 1 } })
}
/** Resume a held sale; an asked-for discount comes back only when `approved` (otherwise the sale resumes without it). */
export function resumeHeld(id: string, approved?: boolean) {
  load()
  const h = state.held.find((x) => x.id === id)
  if (!h) return
  const discount = h.discount && (!h.discount.requestId || approved) ? { amount: h.discount.amount, pct: h.discount.pct } : undefined
  // The counter's current sale (if any) is held in its place.
  const park: Held[] = state.cart.lines.length ? [{ id: `H-${state.seq.held}`, customerId: state.cart.customerId, lines: state.cart.lines, at: now() }] : []
  commit({
    ...state,
    held: [...park, ...state.held.filter((x) => x.id !== id)],
    cart: { customerId: h.customerId, lines: h.lines, discount },
    seq: { ...state.seq, held: state.seq.held + park.length },
  })
}

export type Payment = { method: "card" | "cash" | "split" | "points"; points: number; sms: boolean }
/**
 * Pay: the receipt (a ZATCA simplified invoice) is issued, stock leaves the branch nearest-expiry first, points are
 * used and earned, and the counter clears. Returns the receipt number and points earned.
 */
export function paySale(o: { toPay: number; earned: number; usedPoints: number; lines: { productId: string; qty: number; price: number; product: boolean; name?: Order["customer"] }[]; customerId: string | null; customer: Order["customer"]; payment: Payment["method"] }) {
  load()
  const id = `R-${BRANCH_CODE[HOME_BRANCH]}-${state.seq.receipt}`
  const products = o.lines.filter((l) => l.product)
  // v16.0: each product line keeps the batch it left, that batch's cost (when it has one) and the real price.
  const taken = products.length ? takeStock(products.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: l.price })), HOME_BRANCH, "sale", id) : []
  const batchOf = new Map(products.map((l, i) => [l, saleLineBatch(taken[i] ?? [], l.price)]))
  const points = { ...state.points }
  if (o.customerId) {
    const c = customersOf(state).find((x) => x.id === o.customerId)
    if (c) points[c.id] = c.points - o.usedPoints + o.earned
  }
  const desk = cashierOf("sales")
  const how = { en: "Counter · Olaya", ar: "الكاونتر · العليا" }
  const paidWith =
    o.payment === "cash" ? { en: "Cash", ar: "كاش" } : o.payment === "split" ? { en: "Cash and card", ar: "كاش وبطاقة" } : o.payment === "points" ? { en: "Points and card", ar: "نقاط وبطاقة" } : { en: "mada", ar: "مدى" }
  const order: Order = {
    id,
    channel: "counter",
    customer: o.customer,
    customerId: o.customerId ?? undefined,
    at: stamp(),
    how,
    items: o.lines.reduce((n, l) => n + l.qty, 0),
    lines: o.lines.map((l) => ({ productId: l.product ? l.productId : undefined, name: l.product ? undefined : l.name, qty: l.qty, price: l.price, ...batchOf.get(l) })),
    paidWith,
    status: "paid",
    branch: HOME_BRANCH,
    total: o.toPay,
    // v12.1: every sale stores who took the money and the Treasury shift it went into.
    cashier: desk?.cashier,
    shift: desk?.shift,
    discount: state.cart.discount?.amount,
    receipt: id,
  }
  commit({
    ...state,
    points,
    cart: { customerId: null, lines: [] },
    addedOrders: [order, ...state.addedOrders],
    soldToday: state.soldToday + o.toPay,
    receiptsToday: state.receiptsToday + 1,
    seq: { ...state.seq, receipt: state.seq.receipt + 1 },
  })
  // Treasury (when it's on): the payment lands in Counter 1's open shift. Card → mada; points cover part and
  // the rest goes on the card; a split sale is half cash, half mada (the counter doesn't capture the split).
  if (o.payment === "cash") postPayment({ source: "sales", method: "cash", amount: o.toPay, ref: id })
  else if (o.payment === "split") {
    const cash = Math.round(o.toPay / 2)
    postPayment({ source: "sales", method: "cash", amount: cash, ref: id })
    postPayment({ source: "sales", method: "mada", amount: o.toPay - cash, ref: id })
  } else postPayment({ source: "sales", method: "mada", amount: o.payment === "points" ? o.toPay - pointsValue(o.usedPoints) : o.toPay, ref: id })
  return id
}

/** Return: an unopened item goes back on the shelf and the refund is logged with a credit note. */
export function refundReceipt(receiptId: string, productId: string, qty: number, amount: number) {
  load()
  const cn = `CN-${BRANCH_CODE[HOME_BRANCH]}-${String(state.seq.creditNote).padStart(4, "0")}`
  returnStock(productId, HOME_BRANCH, qty, receiptId)
  commit({ ...state, soldToday: state.soldToday - amount, seq: { ...state.seq, creditNote: state.seq.creditNote + 1 } })
  return cn
}

/* ------------------------------------------------------------------ pharmacy */

function saveRx(rx: Rx) {
  commit({ ...state, rx: { ...state.rx, [rx.id]: rx } })
}
export const getRx = (id: string) => rxOf(read()).find((r) => r.id === id)

export function scanSerial(id: string) {
  load()
  const rx = getRx(id)
  if (!rx || rx.serials.scanned >= rx.serials.total) return rx?.serials
  const serials = { ...rx.serials, scanned: rx.serials.scanned + 1 }
  saveRx({ ...rx, serials, status: rx.status === "new" ? "preparing" : rx.status })
  return serials
}
/** Swap for the generic (only when the doctor allowed substitution and the patient agreed). */
export function swapGeneric(id: string, productId: string) {
  load()
  const rx = getRx(id)
  if (!rx) return
  const items = rx.items.map((i) => (i.productId === productId && i.generic ? { ...i, productId: i.generic, generic: undefined, substitutedFrom: i.productId } : i))
  saveRx({ ...rx, items, status: rx.status === "new" ? "preparing" : rx.status })
}
/**
 * Dispense: the items that can go now leave the shelf (FEFO) and are handed over; items waiting for the insurer stay on
 * the prescription for later. Controlled items are written to the register.
 */
export function dispenseRx(id: string, isControlled: (productId: string) => boolean, patient: RegisterEntry["patient"], copay: number) {
  load()
  const rx = getRx(id)
  if (!rx) return
  const { now: go, later } = dispenseSplit(rx)
  // One pack per prescription line: `qty` on an Rx item is the dose count (30 tablets = 1 pack of 30), and the line is
  // priced as one pack (rxLinePrice). v16.0: the line keeps the batch it left, its cost and the price.
  const products = getStockProducts()
  const prices = go.map((i) => rxLinePrice(i, products.find((p) => p.id === i.productId)))
  const taken = takeStock(
    go.map((i, n) => ({ productId: i.productId, qty: 1, unitPrice: prices[n] })),
    HOME_BRANCH,
    "dispense",
    rx.id
  )
  const dispensed = go.map((i, n) => ({ productId: i.productId, ...saleLineBatch(taken[n] ?? [], prices[n]) }))
  const entries = go.filter((i) => isControlled(i.productId)).map((i) => ({ at: now(), productId: i.productId, qty: i.qty, patient, rx: rx.id }))
  const next: Rx = { ...rx, status: "handedOver", items: later.length ? later : rx.items, later: later.map((l) => l.productId), dispensed: [...(rx.dispensed ?? []), ...dispensed] }
  commit({ ...state, rx: { ...state.rx, [rx.id]: next }, register: [...entries, ...state.register], soldToday: state.soldToday + copay })
  // The co-pay is taken on the Pharmacy counter's card machine.
  postPayment({ source: "pharmacy", method: "mada", amount: copay, ref: rx.id })
}
/** Moves a prescription along the queue (New → Preparing → Pharmacist check → Ready). */
export function setRxStatus(id: string, status: Rx["status"]) {
  load()
  const rx = getRx(id)
  if (rx) saveRx({ ...rx, status })
}

/* ------------------------------------------------------------------ orders */

const getOrder = (id: string) => ordersOf(read()).find((o) => o.id === id)
function saveOrder(o: Order) {
  commit({ ...state, orders: { ...state.orders, [o.id]: o } })
}
export function togglePicked(id: string, index: number) {
  load()
  const o = getOrder(id)
  if (!o) return
  saveOrder({ ...o, lines: o.lines.map((l, i) => (i === index ? { ...l, picked: !l.picked } : l)) })
}
export function setDriver(id: string, driver: string) {
  load()
  const o = getOrder(id)
  if (o?.fulfilment) saveOrder({ ...o, fulfilment: { ...o.fulfilment, driver } })
}
/** Mark as packed: every item is picked, stock leaves the branch, the driver is told (pick-up orders: ready for pick-up). */
export function markPacked(id: string) {
  load()
  const o = getOrder(id)
  if (!o) return
  takeStock(
    o.lines.filter((l) => l.productId).map((l) => ({ productId: l.productId!, qty: l.qty })),
    o.branch,
    "sale",
    o.id
  )
  const status = o.fulfilment?.kind === "pickup" ? "readyForPickup" : "packed"
  saveOrder({ ...o, status, lines: o.lines.map((l) => ({ ...l, picked: true })), times: { ...o.times, packing: o.times?.packing ?? now() } })
}
/** Out for delivery → Delivered (pick-up: Picked up). */
export function advanceOrder(id: string) {
  load()
  const o = getOrder(id)
  if (!o) return
  const t = now()
  if (o.status === "packed") saveOrder({ ...o, status: "outForDelivery", times: { ...o.times, out: t } })
  else if (o.status === "outForDelivery") saveOrder({ ...o, status: "delivered", times: { ...o.times, delivered: t } })
  else if (o.status === "readyForPickup") saveOrder({ ...o, status: "pickedUp", times: { ...o.times, delivered: t } })
}
export function cancelOrder(id: string) {
  load()
  const o = getOrder(id)
  if (o) saveOrder({ ...o, status: "cancelled" })
}

/* ------------------------------------------------------------------ subscriptions */

const getSub = (id: string) => subsOf(read()).find((x) => x.id === id)
function saveSub(x: Subscription, extra: Partial<State> = {}) {
  const added = (state.addedSubs ?? []).some((a) => a.id === x.id)
  commit(added ? { ...state, ...extra, addedSubs: state.addedSubs.map((a) => (a.id === x.id ? x : a)) } : { ...state, ...extra, subs: { ...state.subs, [x.id]: x } })
}
/** Refill now: an order goes out tomorrow, one refill comes off the prescription, the next date moves a month on. */
export function refillNow(id: string) {
  load()
  const x = getSub(id)
  if (!x) return
  const orderId = so(state.seq.so)
  const tomorrow = addDays(SALES_TODAY, 1)
  const plan = plansOf(state).find((p) => p.id === x.planId)
  const c = customersOf(state).find((cu) => cu.id === x.customerId)
  const order: Order = {
    id: orderId,
    channel: "subscription",
    customer: c?.name ?? { en: x.customerId, ar: x.customerId },
    customerId: x.customerId,
    at: stamp(),
    how: plan?.name ?? { en: "", ar: "" },
    items: x.items.length,
    lines: x.items.map((i) => ({ productId: i.productId, name: i.name, qty: 1, price: 0 })),
    paidWith: x.paysWith,
    status: "toPack",
    branch: HOME_BRANCH,
    fulfilment: x.how === "pickup" ? { kind: "pickup", cold: false } : { kind: "delivery", slot: { en: "Tomorrow 12:00–14:00", ar: "بكرة 12:00–14:00" }, cold: false },
    total: x.eachMonth,
  }
  const next: Subscription = {
    ...x,
    status: "active",
    rx: x.rx && { ...x.rx, refillsLeft: x.rx.refillsLeft - 1 },
    next: addMonths(tomorrow, 1),
    refills: x.refills + 1,
    history: [{ date: tomorrow, how: x.how === "pickup" ? "pickedUp" : "delivered", order: orderId, amount: x.eachMonth, afterInsurer: !!x.afterInsurer, branch: x.pickupBranch }, ...x.history],
  }
  commit({
    ...state,
    subs: { ...state.subs, [x.id]: next },
    addedOrders: [order, ...state.addedOrders],
    seq: { ...state.seq, so: state.seq.so + 1 },
  })
  return orderId
}
export function skipMonth(id: string) {
  load()
  const x = getSub(id)
  if (!x) return
  const next = addMonths(x.next, 1)
  saveSub({ ...x, next })
  return next
}
/** Pause for 1 or 2 months (refills restart on that date) or until resumed. */
export function pauseSub(id: string, months: 1 | 2 | null) {
  load()
  const x = getSub(id)
  if (!x) return
  const till = months ? addMonths(x.next, months) : undefined
  saveSub({ ...x, status: "paused", pausedTill: till, next: till ?? x.next })
  return till
}
export function resumeSub(id: string) {
  load()
  const x = getSub(id)
  if (!x) return
  const next = x.next < SALES_TODAY ? addDays(SALES_TODAY, 1) : x.next
  saveSub({ ...x, status: "active", pausedTill: undefined, next })
}
export function setSubItems(id: string, keep: number[]) {
  load()
  const x = getSub(id)
  if (x) saveSub({ ...x, items: x.items.filter((_, i) => keep.includes(i)) })
}
/** A new card is on file after the payment link: the failed renewal goes through. */
export function retryPayment(id: string) {
  load()
  const x = getSub(id)
  if (!x) return
  saveSub({ ...x, status: "active", paysWith: { en: "Card ·· 6402", ar: "بطاقة ·· 6402" }, next: addMonths(x.next, 1), refills: x.refills + 1 })
}

/* ------------------------------------------------------------------ business accounts */

const getAccount = (id: string) => accountsOf(read()).find((a) => a.id === id)
function saveAccount(a: Account) {
  const isAdded = state.addedAccounts.some((x) => x.id === a.id)
  commit(isAdded ? { ...state, addedAccounts: state.addedAccounts.map((x) => (x.id === a.id ? a : x)) } : { ...state, accounts: { ...state.accounts, [a.id]: a } })
}
export function sendQuote(accountId: string, q: Omit<Quote, "id" | "sent" | "status">) {
  load()
  const a = getAccount(accountId)
  if (!a) return
  const id = `QT-2611-${String(state.seq.quote).padStart(3, "0")}`
  const quote: Quote = { ...q, id, sent: SALES_TODAY, status: "waiting" }
  state = { ...state, seq: { ...state.seq, quote: state.seq.quote + 1 } }
  saveAccount({ ...a, quotes: [quote, ...a.quotes] })
  return id
}
export function setPrices(accountId: string, prices: PriceItem[]) {
  load()
  const a = getAccount(accountId)
  // The headline "N% under list" follows their prices once they are edited.
  if (a) saveAccount({ ...a, prices, underList: underList(prices) })
}
export function addAccount(a: Account) {
  load()
  commit({ ...state, addedAccounts: [a, ...state.addedAccounts] })
}

/* ------------------------------------------------------------------ offers, plans, loyalty */

export function addOffer(o: Offer) {
  load()
  commit({ ...state, addedOffers: [o, ...state.addedOffers] })
}
export function addPlan(p: Plan) {
  load()
  commit({ ...state, addedPlans: [...state.addedPlans, p] })
}
export function setLoyalty(l: State["loyalty"]) {
  load()
  commit({ ...state, loyalty: l })
}

/* ------------------------------------------------------------------ v12.1 · cancelled receipts */

/**
 * An approved receipt cancellation brings its items back on the shelf, once (the receipt itself stays in the log, marked
 * cancelled). Called from the Sales frame for every approved cancellation; repeated calls do nothing.
 */
export function applyCancelledReceipt(requestId: string, receiptId: string, items: { productId: string; qty: number }[]) {
  load()
  if (state.cancelApplied.includes(requestId)) return
  for (const i of items) returnStock(i.productId, HOME_BRANCH, i.qty, receiptId)
  commit({ ...state, cancelApplied: [...state.cancelApplied, requestId] })
}

/* ------------------------------------------------------------------ v12.3 · plans and subscribers */

/** A subscription still counts toward its plan until it's ended. */
export const isLive = (x: Subscription) => x.status !== "ended"
const seedLive = (planId: string) => SUBSCRIPTIONS.filter((x) => x.planId === planId && isLive(x)).length

/**
 * A plan's subscribers right now: the design's figure ("412 active") moved by this session's adds, ends and plan
 * changes. Plans created this session start at 0.
 */
export function useSubscriberCounts() {
  const plans = usePlans()
  const subs = useSubscriptions()
  return Object.fromEntries(plans.map((p) => [p.id, Math.max(0, p.active + subs.filter((x) => x.planId === p.id && isLive(x)).length - seedLive(p.id))])) as Record<string, number>
}
/** Plans you can sign new subscribers up to (not ended, open for sign-ups). */
export const isOpenPlan = (p: Plan) => p.status !== "ended" && p.openForSignups !== false

function savePlan(p: Plan) {
  const added = state.addedPlans.some((x) => x.id === p.id)
  commit(added ? { ...state, addedPlans: state.addedPlans.map((x) => (x.id === p.id ? p : x)) } : { ...state, planEdits: { ...(state.planEdits ?? {}), [p.id]: p } })
}
const getPlan = (id: string) => plansOf(read()).find((p) => p.id === id)

/** Edit plan: name and description apply now; price and discount from each subscriber's next renewal. */
export function updatePlan(id: string, patch: Partial<Plan>) {
  load()
  const p = getPlan(id)
  if (p) savePlan({ ...p, ...patch })
}

/** Delete plan: only a plan with no subscriptions in any status (otherwise it's ended instead). Returns false if refused. */
export function deletePlan(id: string, subscribers: number) {
  load()
  const anySub = subsOf(state).some((x) => x.planId === id)
  if (subscribers > 0 || anySub) return false
  commit({ ...state, addedPlans: state.addedPlans.filter((p) => p.id !== id), deletedPlans: [...new Set([...(state.deletedPlans ?? []), id])] })
  return true
}

/**
 * End plan (it has subscribers): move them to another open plan now, or end each subscription at its next renewal.
 * The plan becomes `ended`; its known subscriptions move or end, and the plan's count goes to the target plan.
 */
export function endPlan(id: string, how: { moveTo: string } | { atRenewal: true }, subscribers: number) {
  load()
  const p = getPlan(id)
  if (!p) return
  const subs = subsOf(state).filter((x) => x.planId === id && isLive(x))
  const subsEdits = { ...state.subs }
  let addedSubs = state.addedSubs ?? []
  const put = (x: Subscription) => {
    if (addedSubs.some((a) => a.id === x.id)) addedSubs = addedSubs.map((a) => (a.id === x.id ? x : a))
    else subsEdits[x.id] = x
  }
  let planEdits = { ...(state.planEdits ?? {}) }
  let addedPlans = state.addedPlans
  const putPlan = (pl: Plan) => {
    if (addedPlans.some((a) => a.id === pl.id)) addedPlans = addedPlans.map((a) => (a.id === pl.id ? pl : a))
    else planEdits = { ...planEdits, [pl.id]: pl }
  }
  if ("moveTo" in how) {
    for (const x of subs) put({ ...x, planId: how.moveTo, planChanges: [{ from: id, to: how.moveTo, on: SALES_TODAY }, ...(x.planChanges ?? [])] })
    const target = getPlan(how.moveTo)
    // The design-figure part of the count moves too (the subscriptions not listed here).
    if (target) putPlan({ ...target, active: target.active + Math.max(0, subscribers - subs.length) })
  } else {
    for (const x of subs) put({ ...x, status: "ended", endReason: "other", endedAt: x.next })
  }
  putPlan({ ...p, status: "ended", endedAt: SALES_TODAY, active: 0 })
  commit({ ...state, subs: subsEdits, addedSubs, planEdits, addedPlans })
}

/** Add subscriber: one live subscription per patient per plan (the dialog checks first). */
export function addSubscriber(o: { customerId: string; planId: string; starts: string; how: "delivery" | "pickup"; paysWith: Bi; eachMonth: number }) {
  load()
  const n = (state.addedSubs ?? []).length + 1
  const x: Subscription = {
    id: `SUB-NEW-${String(n).padStart(3, "0")}`,
    customerId: o.customerId,
    planId: o.planId,
    detail: { en: "New", ar: "جديد" },
    items: [],
    next: o.starts,
    how: o.how,
    pickupBranch: o.how === "pickup" ? HOME_BRANCH : undefined,
    status: "active",
    since: o.starts.slice(0, 7),
    refills: 0,
    eachMonth: o.eachMonth,
    paysWith: o.paysWith,
    history: [],
  }
  commit({ ...state, addedSubs: [x, ...(state.addedSubs ?? [])] })
  return x.id
}
export const hasLiveSub = (subs: Subscription[], customerId: string, planId: string) => subs.some((x) => x.customerId === customerId && x.planId === planId && isLive(x))

/** Change plan: the medicines carry over; the new price starts on the chosen date. */
export function changePlan(id: string, planId: string, on: string) {
  load()
  const x = getSub(id)
  if (x) saveSub({ ...x, planId, planChanges: [{ from: x.planId, to: planId, on }, ...(x.planChanges ?? [])] })
}

/** End subscription: never deleted; no more refills or charges after the chosen date. */
export function endSubscription(id: string, on: string, reason: EndReason) {
  load()
  const x = getSub(id)
  if (x) saveSub({ ...x, status: "ended", endReason: reason, endedAt: on, pausedTill: undefined })
}

/* ------------------------------------------------------------------ v12.4 · quotes and accounts */

const quoteNo = (n: number) => `QT-2611-${String(n).padStart(3, "0")}`
/** The number the next new quote gets ("QT-2611-008"). */
export const useNextQuoteNo = () => useSlice((s) => quoteNo(s.seq.quote))

/**
 * Save a quote from the builder: a new one gets the next number; editing a quote that was already sent and sending it
 * again saves version 2 (and so on). Status: draft (Save draft), waiting (sent, "Waiting for them") or approval (a
 * line is under the price list beyond the user's limit; it waits for the discount request).
 */
export function saveQuote(accountId: string, q: Omit<Quote, "id" | "sent" | "version"> & { id?: string }) {
  load()
  const a = getAccount(accountId)
  if (!a) return
  const prev = q.id ? a.quotes.find((x) => x.id === q.id) : undefined
  const id = prev?.id ?? quoteNo(state.seq.quote)
  const wasSent = prev && (prev.status === "waiting" || prev.status === "approval")
  const sending = q.status === "waiting" || q.status === "approval"
  const version = (prev?.version ?? 1) + (wasSent && sending ? 1 : 0)
  const quote: Quote = { ...q, id, sent: SALES_TODAY, version }
  if (!prev) state = { ...state, seq: { ...state.seq, quote: state.seq.quote + 1 } }
  saveAccount({ ...a, quotes: prev ? a.quotes.map((x) => (x.id === id ? quote : x)) : [quote, ...a.quotes] })
  return { id, version }
}
/** Cancel quote: it stays in the list, marked Cancelled, with the reason. */
export function cancelQuote(accountId: string, quoteId: string, reason: string) {
  load()
  const a = getAccount(accountId)
  if (a) saveAccount({ ...a, quotes: a.quotes.map((q) => (q.id === quoteId ? { ...q, status: "cancelled", cancelReason: reason } : q)) })
}
/** Duplicate: a new draft with the same lines, discount and notes. */
export function duplicateQuote(accountId: string, quoteId: string) {
  load()
  const a = getAccount(accountId)
  const q = a?.quotes.find((x) => x.id === quoteId)
  if (!a || !q) return
  const id = quoteNo(state.seq.quote)
  state = { ...state, seq: { ...state.seq, quote: state.seq.quote + 1 } }
  saveAccount({ ...a, quotes: [{ ...q, id, status: "draft", sent: SALES_TODAY, version: 1, cancelReason: undefined, requestId: undefined }, ...a.quotes] })
  return id
}

/** Quotes, orders (this session's and earlier) or a balance: such an account can't be deleted, only deactivated. */
export const hasHistory = (a: Account, orders: Order[]) => a.quotes.length > 0 || (a.history?.length ?? 0) > 0 || orders.some((o) => o.accountId === a.id) || a.balance !== 0

/** Edit account: details, price list, credit, pays in / by, contract until. Sent quotes keep their prices. */
export function updateAccount(id: string, patch: Partial<Account>) {
  load()
  const a = getAccount(id)
  if (a) saveAccount({ ...a, ...patch })
}
/** Deactivate (no new quotes or orders; statements continue), optionally cancelling its open quotes; or turn it back on. */
export function setAccountStatus(id: string, status: "active" | "inactive", cancelOpen = false) {
  load()
  const a = getAccount(id)
  if (!a) return
  const open = (q: Quote) => q.status === "draft" || q.status === "waiting" || q.status === "approval"
  saveAccount({ ...a, status, quotes: cancelOpen ? a.quotes.map((q) => (open(q) ? { ...q, status: "cancelled" as const, cancelReason: "Account deactivated" } : q)) : a.quotes })
}
/** Delete account: only without quotes, orders or a balance (otherwise false, and the UI offers Deactivate). */
export function deleteAccount(id: string) {
  load()
  const a = getAccount(id)
  if (!a || hasHistory(a, ordersOf(state))) return false
  commit({ ...state, addedAccounts: state.addedAccounts.filter((x) => x.id !== id), deletedAccounts: [...new Set([...(state.deletedAccounts ?? []), id])] })
  return true
}
