import { round2 } from "@/modules/billing/money"
import type { Product } from "@/modules/stock/data"
import {
  COVERED_AT_COUNTER,
  DELIVERY_FEE,
  FREE_DELIVERY_OVER,
  LOYALTY,
  NEAR_LIMIT,
  SALES_TODAY,
  VAT_RATE,
  type Account,
  type Customer,
  type Offer,
  type Order,
  type QuoteLine,
  type Rx,
  type RxItem,
  type Service,
  type Tier,
} from "./data"

/* Sales rules: cart totals (offers, insurer share, VAT, points), dispensing money, order totals, credit, refills. */

const DAY = 86_400_000
const day = (iso: string) => Date.parse(iso.slice(0, 10) + "T00:00:00Z")
export const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / DAY)
export const addDays = (iso: string, n: number) => new Date(day(iso) + n * DAY).toISOString().slice(0, 10)
/** Same day next month (2 Dec → 2 Jan). */
export function addMonths(iso: string, n: number) {
  const d = new Date(day(iso))
  d.setUTCMonth(d.getUTCMonth() + n)
  return d.toISOString().slice(0, 10)
}
export const isToday = (iso: string) => iso.slice(0, 10) === SALES_TODAY

/* ------------------------------------------------------------------ cart */

/** A counter line: a product from Stock or a service (branches without Stock). */
export type Sellable = { id: string; price: number; vatRate: 0 | 15; category?: Product["category"]; rxOnly?: boolean; name: Product["name"] }
export const fromProduct = (p: Product): Sellable => ({ id: p.id, price: p.prices.counter, vatRate: p.vatRate, category: p.category, rxOnly: p.rxOnly, name: p.name })
export const fromService = (s: Service): Sellable => ({ id: s.id, price: s.price, vatRate: s.vatRate, name: s.name })

export type PricedLine = {
  item: Sellable
  qty: number
  gross: number
  offer: number
  offerId?: string
  insurer: number
  vat: number
}

/** Running "2nd one half price" offers on the counter: every second unit of a line in scope is half price. */
export function lineOffer(item: Sellable, qty: number, offers: Offer[], channel: "counter" | "online") {
  if (item.rxOnly || !item.category) return { offer: 0 }
  const o = offers.find((x) => x.state === "running" && x.type === "secondHalf" && x.channels !== (channel === "counter" ? "online" : "counter") && x.scope.includes(item.category!))
  if (!o) return { offer: 0 }
  return { offer: round2(Math.floor(qty / 2) * item.price * 0.5), offerId: o.id }
}

/**
 * Prices a cart: offers first (never on prescription medicines), then the insurer's share on covered items (diabetes
 * supplies at the counter), then VAT on each line's price after the offer. The customer pays the rest.
 */
export function priceCart(lines: { item: Sellable; qty: number }[], customer: Customer | undefined, offers: Offer[]) {
  const priced: PricedLine[] = lines.map(({ item, qty }) => {
    const gross = round2(item.price * qty)
    const { offer, offerId } = lineOffer(item, qty, offers, "counter")
    const net = gross - offer
    const covered = !!customer?.insurance && !!item.category && COVERED_AT_COUNTER.includes(item.category)
    const insurer = covered ? round2(net * customer!.insurance!.cover) : 0
    const vat = round2((net * item.vatRate) / 100)
    return { item, qty, gross, offer, offerId, insurer, vat }
  })
  const sum = (k: "gross" | "offer" | "insurer" | "vat") => round2(priced.reduce((n, l) => n + l[k], 0))
  const subtotal = sum("gross")
  const offer = sum("offer")
  const insurer = sum("insurer")
  const vat = sum("vat")
  const toPay = round2(subtotal - offer - insurer + vat)
  return { lines: priced, subtotal, offer, insurer, vat, toPay, vatRate: priced.some((l) => l.item.vatRate) ? 15 : 0 }
}

/* ------------------------------------------------------------------ loyalty */

/** Points earned on what the customer pays (never on the insurer's share): 1 per SAR. */
export const pointsEarned = (paid: number) => Math.floor(paid * LOYALTY.earnPerSar)
/** What points are worth: 100 points = SAR 1. */
export const pointsValue = (points: number) => round2(points / LOYALTY.pointsPerSar)
/** Points that can go on this sale (no more than it costs). */
export const pointsUsable = (points: number, toPay: number) => Math.min(points, Math.floor(toPay * LOYALTY.pointsPerSar))
export function tierOf(points: number): { tier: Tier; next?: Tier; toNext: number; progress: number } {
  const tiers = LOYALTY.tiers
  let i = tiers.length - 1
  while (i > 0 && points < tiers[i].from) i--
  const next = tiers[i + 1]
  if (!next) return { tier: tiers[i].id, toNext: 0, progress: 1 }
  return { tier: tiers[i].id, next: next.id, toNext: next.from - points, progress: (points - tiers[i].from) / (next.from - tiers[i].from) }
}

/* ------------------------------------------------------------------ pharmacy */

/** One pack per prescription line unless stated: the price is the pack's counter price. */
export const rxLinePrice = (item: RxItem, product?: Product) => round2(product?.prices.counter ?? 0)
/** Medicines total, insurer share and co-pay for a set of prescription lines. */
export function rxMoney(items: RxItem[], products: Product[]) {
  let total = 0
  let insurer = 0
  for (const it of items) {
    const p = products.find((x) => x.id === it.productId)
    const price = rxLinePrice(it, p)
    total += price
    // Items waiting for approval count at their cover: the insurer's share is what it pays once it approves.
    if (it.cover) insurer += price * it.cover
  }
  total = round2(total)
  insurer = round2(insurer)
  return { total, insurer, copay: round2(total - insurer), cover: items.find((i) => i.cover)?.cover }
}
/** Items that can go now (not waiting for the insurer) and the ones that wait. */
export const dispenseSplit = (rx: Rx) => ({ now: rx.items.filter((i) => !i.needsApproval), later: rx.items.filter((i) => i.needsApproval) })
export const isWaiting = (rx: Rx) => rx.status === "new" || rx.status === "preparing" || rx.status === "check"

/* ------------------------------------------------------------------ orders */

export const orderItemsValue = (o: Order) => round2(o.lines.reduce((n, l) => n + l.qty * l.price, 0))
export const couponValue = (o: Order) => (o.coupon ? round2(orderItemsValue(o) * o.coupon.rate) : 0)
export const deliveryFee = (o: Order) => (o.fulfilment?.kind === "delivery" && orderItemsValue(o) - couponValue(o) < FREE_DELIVERY_OVER ? DELIVERY_FEE : 0)
/** Online orders add up their lines (coupon, free delivery over SAR 200); the others carry their invoice total. */
export const orderTotal = (o: Order) => (o.total !== undefined ? o.total : round2(orderItemsValue(o) - couponValue(o) + deliveryFee(o)))
export const isOpenOnline = (o: Order) => o.channel === "online" && o.status === "toPack"
/** Online orders that can still be cancelled (not out of the door yet). */
export const canCancel = (o: Order) => o.channel === "online" && (o.status === "toPack" || o.status === "packed" || o.status === "readyForPickup")

/* ------------------------------------------------------------------ business accounts */

export type AccountState = "good" | "near" | "overdue" | "inactive"
export const accountState = (a: Account): AccountState =>
  a.status === "inactive" ? "inactive" : a.lateDays > 0 ? "overdue" : a.balance >= a.creditLimit * NEAR_LIMIT ? "near" : "good"

/* ------------------------------------------------------------------ quotes (v12.4) */

/**
 * Quote totals: subtotal (qty × unit price), the extra discount on the whole quote (% or SAR, never more than the
 * subtotal), VAT 15% on the VAT lines after their share of the discount, and the total.
 */
export function quoteTotals(lines: Pick<QuoteLine, "qty" | "unitPrice" | "vat">[], extra?: { type: "pct" | "amount"; value: number }) {
  const subtotal = round2(lines.reduce((n, l) => n + l.qty * l.unitPrice, 0))
  const raw = !extra || !extra.value ? 0 : extra.type === "pct" ? (subtotal * extra.value) / 100 : extra.value
  const discount = round2(Math.min(Math.max(0, raw), subtotal))
  const taxable = lines.filter((l) => l.vat).reduce((n, l) => n + l.qty * l.unitPrice, 0)
  const share = subtotal ? 1 - discount / subtotal : 0
  const vat = round2(taxable * share * VAT_RATE)
  return { subtotal, discount, vat, total: round2(subtotal - discount + vat) }
}
/** How far a line's price is under its price-list price, in % (0 when it isn't under, or isn't on a list). */
export const linePctUnder = (l: Pick<QuoteLine, "unitPrice" | "theirs" | "list" | "kind">) => {
  const ref = l.theirs ?? l.list
  if (l.kind === "custom" || !ref || l.unitPrice >= ref) return 0
  return Math.round(((ref - l.unitPrice) / ref) * 1000) / 10
}
/** Orders on credit are blocked when the account is overdue or the order would pass the credit limit. */
export const creditBlock = (a: Account, amount = 0): "overdue" | "limit" | undefined =>
  a.lateDays > 0 ? "overdue" : a.balance + amount > a.creditLimit ? "limit" : undefined
export const underList = (prices: { list: number; theirs: number }[]) =>
  prices.length ? Math.round((prices.reduce((n, p) => n + (p.list - p.theirs) / p.list, 0) / prices.length) * 100) : 0

/* ------------------------------------------------------------------ offers */

/** A new offer's state from its dates (demo clock). */
export const offerState = (from: string, to?: string) => (to && to < SALES_TODAY ? "ended" : from > SALES_TODAY ? "scheduled" : "running")
