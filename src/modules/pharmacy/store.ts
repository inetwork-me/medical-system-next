"use client"

import * as React from "react"

import type { Bi } from "@/lib/mock/bi"
import { writeAudit } from "@/modules/settings/store"
import { BATCHES, PRODUCTS, type Batch, type BranchId, type Product } from "@/modules/stock/data"
import {
  addProduct as addStockProduct,
  getBatches as getStockRows,
  getProducts as getStockProducts,
  receiveBatch as receiveStockBatch,
  getMoves,
  sellFromBatch,
  updateProduct as updateStockProduct,
  useBatches,
  useMoves,
  useProducts,
  writeOffBatch,
  type StockMove,
} from "@/modules/stock/store"
import {
  BATCH_EXTRA,
  CATALOG,
  COUNTER_PATIENT,
  DESIGN_ORDER,
  FIRST_SALE,
  HELD_SALES,
  NEXT_SALE_SEQ,
  PHARMACY_BRANCH,
  PHARMACY_TODAY,
  PNL_30,
  SALE_HISTORY,
  WRITE_OFF_HISTORY,
  factKey,
  type Cart,
  type CartLine,
  type HeldSale,
  type PatientId,
  type SaleLine,
  type WriteOff,
} from "./data"
import { atBranch, cartTotals, offerPrice, expiredOnShelf, expiryBucket, isExpired, isSellable, linesFromMoves, pnl, recommendedBatch, round2, sellOrder, withDelta, writeOffDelta, type PBatch } from "./rules"

/**
 * Pharmacy session store (sessionStorage `ms.pharmacy.session`, like the other module stores). Products and batches are the
 * Stock store's, the one set Stock and Sales read too: Pharmacy reads them live, sells from them (`sellFromBatch`), receives
 * into them (`receiveBatch`) and adds products to them, so every module sees the same packs come and go. What only Pharmacy
 * keeps lives here: sale lines with their batch cost and real price, write-offs, offers, the current sale and held sales.
 */

type State = {
  lines: SaleLine[]
  writeOffs: WriteOff[]
  /** Returned to the supplier (credit note): the packs leave but it's no loss. */
  returns: WriteOff[]
  /** Batches closed this session (written off or returned), with how they looked, since Stock drops its written-off rows. */
  closed: Record<string, PBatch>
  /** Offer price per batch (Batches › Discount). */
  offers: Record<string, number>
  /** Supplier invoices of batches received this session (product:batchNo → invoice). */
  invoices: Record<string, string>
  /** Products added from Pharmacy this session (they lead the Products list); the products themselves are Stock's. */
  addedIds: string[]
  /** The batch received last this session (product:batchNo): Batches & expiry marks it "Just received". */
  lastReceived?: string
  cart: Cart
  held: HeldSale[]
  seq: number
}

const KEY = "ms.pharmacy.session"
const FIRST_CART: Cart = {
  saleId: FIRST_SALE,
  patient: "sara",
  lines: [
    { productId: "amlodipine-5", batchNo: "B-23655", qty: 2, unitPrice: 18.5 },
    { productId: "augmentin-1g", batchNo: "A-1903", qty: 1, unitPrice: 46.75 },
    { productId: "panadol-extra-24", batchNo: "P-87005", qty: 2, unitPrice: 9.5 },
  ],
}
const EMPTY: State = {
  lines: [],
  writeOffs: [],
  returns: [],
  closed: {},
  offers: {},
  invoices: {},
  addedIds: [],
  cart: FIRST_CART,
  held: HELD_SALES,
  seq: NEXT_SALE_SEQ,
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
const usePharmacyState = () => React.useSyncExternalStore(subscribe, read, serverState)

/* ------------------------------------------------------------------ products */

function mergeProducts(stock: Product[], s: State): Product[] {
  const all = stock
  const rank = (id: string) => {
    const i = DESIGN_ORDER.indexOf(id)
    return i < 0 ? DESIGN_ORDER.length : i
  }
  // Products added this session lead; then the design's order; then the rest of the shared catalogue as Stock lists it.
  const added = new Set(s.addedIds ?? [])
  return all.map((p, i) => ({ p, i })).sort((a, b) => Number(added.has(b.p.id)) - Number(added.has(a.p.id)) || rank(a.p.id) - rank(b.p.id) || a.i - b.i).map((x) => x.p)
}

/** The one catalogue: Stock's products (the Pharmacy designs' medicines are in it), in the Pharmacy designs' order. */
export function usePharmacyProducts(): Product[] {
  const stock = useProducts()
  const s = usePharmacyState()
  return React.useMemo(() => mergeProducts(stock, s), [stock, s])
}

/* ------------------------------------------------------------------ batches */

const BRANCH_RANK: Record<BranchId, number> = { olaya: 0, malaz: 1, jeddah: 2 }

/** Stock's batch rows grouped by product and batch number (one row per branch), with cost, price and supplier filled in. */
function aggregate(stockRows: Batch[], s: State, products: Product[], lines: SaleLine[]): PBatch[] {
  const groups = new Map<string, { rows: PBatch["rows"]; base: Batch }>()
  for (const b of stockRows) {
    const k = factKey(b.productId, b.batchNo)
    const g = groups.get(k) ?? groups.set(k, { rows: [], base: b }).get(k)!
    g.rows.push({ id: b.id, branch: b.branch, qty: b.qty, source: "stock" })
  }
  const soldOf = new Map<string, number>()
  for (const l of lines) soldOf.set(factKey(l.productId, l.batchNo), (soldOf.get(factKey(l.productId, l.batchNo)) ?? 0) + l.qty)
  const out: PBatch[] = []
  for (const [key, g] of groups) {
    if (s.closed[key]) continue
    const facts = { ...g.base, ...BATCH_EXTRA[key], ...(s.invoices?.[key] && { invoice: s.invoices[key] }) }
    const p = products.find((x) => x.id === g.base.productId)
    const main = p?.suppliers.find((x) => x.main) ?? p?.suppliers[0]
    const rows = g.rows.sort((a, b) => BRANCH_RANK[a.branch] - BRANCH_RANK[b.branch])
    const qty = rows.reduce((n, r) => n + r.qty, 0)
    const basePrice = facts.sellPrice ?? p?.prices.counter ?? 0
    const offer = s.offers[key]
    out.push({
      ...g.base,
      id: rows[0].id,
      branch: rows[0].branch,
      key,
      qty,
      supplierId: facts.supplierId ?? main?.supplierId,
      unitCost: facts.unitCost ?? main?.cost ?? p?.prices.cost ?? 0,
      sellPrice: offer ?? basePrice,
      basePrice,
      onOffer: offer !== undefined,
      receivedAt: facts.receivedAt,
      receivedQty: facts.receivedQty ?? qty + (soldOf.get(key) ?? 0),
      invoice: facts.invoice,
      action: facts.action,
      closed: !!facts.closed || qty === 0,
      rows,
    })
  }
  return [...out, ...Object.values(s.closed)]
}

/**
 * This session's sale lines: Pharmacy's own counter sales plus what Sales › Counter and Sales › Pharmacy sold out of the same
 * batches (read from the Stock moves, each with its batch cost and real price; Pharmacy's own sales are moves too, so they're
 * skipped there and counted once).
 */
function sessionLines(s: State, moves: StockMove[], products: Product[]) {
  const own = new Set(s.lines.map((l) => l.saleId))
  const costOf = (id: string) => products.find((p) => p.id === id)?.prices.cost ?? 0
  return [...s.lines, ...linesFromMoves(moves, own, costOf)]
}

/** Every batch Pharmacy knows (open and closed), one per product + batch number, all branches added up. */
export function usePharmacyBatches(): PBatch[] {
  const stockRows = useBatches()
  const stockProducts = useProducts()
  const moves = useMoves()
  const s = usePharmacyState()
  return React.useMemo(() => {
    const products = mergeProducts(stockProducts, s)
    return aggregate(stockRows, s, products, [...SALE_HISTORY, ...sessionLines(s, moves, products)])
  }, [stockRows, stockProducts, moves, s])
}
/** The counter's batches: only what is on the counter branch's own shelf (Olaya). */
export function useCounterBatches(): PBatch[] {
  const all = usePharmacyBatches()
  return React.useMemo(() => atBranch(all, PHARMACY_BRANCH), [all])
}

/** Sale lines and write-offs: the history plus this session's (Pharmacy's and Sales'). `session` = only what changed this session. */
export function useLedger() {
  const s = usePharmacyState()
  const moves = useMoves()
  const stockProducts = useProducts()
  const batches = usePharmacyBatches()
  return React.useMemo(() => {
    const lines = sessionLines(s, moves, stockProducts)
    return {
      lines: [...SALE_HISTORY, ...lines],
      // Expired packs still on the shelf are a loss at cost until written off or returned (then the record takes over).
      writeOffs: [...WRITE_OFF_HISTORY, ...s.writeOffs, ...expiredOnShelf(batches, PHARMACY_TODAY)],
      session: { lines, writeOffs: s.writeOffs },
    }
  }, [s, moves, stockProducts, batches])
}

/**
 * Profit & loss · last 30 days for the whole pharmacy: the design's figures plus what this session sold and wrote off
 * (each line at its own batch cost), so a sale at the counter moves revenue, cost and profit at once.
 */
export function usePnl30() {
  const { session } = useLedger()
  const { returns } = usePharmacyState()
  return React.useMemo(() => {
    // The design's write-offs (2,180) already count the expired packs on the shelf (V-1022, G-29110): writing those off
    // adds nothing, returning them takes their loss out.
    const sold = pnl(session.lines)
    const wo = writeOffDelta(session.writeOffs, returns, startPending())
    const d = { ...sold, writeOffs: wo.amount, profit: round2(sold.revenue - sold.cost - wo.amount) }
    const revenue = PNL_30.revenue + d.revenue
    const cost = PNL_30.cost + d.cost
    const writeOffs = PNL_30.writeOffs + d.writeOffs
    const profit = revenue - cost - writeOffs
    return {
      revenue,
      cost,
      writeOffs,
      profit,
      margin: revenue ? profit / revenue : 0,
      packs: PNL_30.packs + d.qty,
      writeOffBatches: PNL_30.writeOffBatches + wo.batches,
      batches: PNL_30.batches,
      delta: d,
      /** The session's write-off change as entries (for grouping by supplier against the design's figures). */
      deltaWriteOffs: wo.list,
    }
  }, [session, returns])
}

/** Expired packs on the shelf before the session changed anything (already in the design's write-off figures). */
let START_PENDING: WriteOff[] | null = null
function startPending() {
  if (!START_PENDING) {
    const products = mergeProducts(PRODUCTS, EMPTY)
    START_PENDING = expiredOnShelf(aggregate(BATCHES, EMPTY, products, SALE_HISTORY), PHARMACY_TODAY)
  }
  return START_PENDING
}

/* ------------------------------------------------------------------ catalogue figures (design constants + the session's change) */

function sampleFigures(batches: PBatch[], products: Product[], today: string) {
  const open = batches.filter((b) => !b.closed)
  const live = open.filter((b) => isSellable(b, today))
  const in90 = live.filter((b) => ["in30", "in90"].includes(expiryBucket(b, today)))
  const stockOf = (id: string) => live.filter((b) => b.productId === id).reduce((n, b) => n + b.qty, 0)
  return {
    products: products.length,
    belowReorder: products.filter((p) => stockOf(p.id) < p.reorder[PHARMACY_BRANCH].point).length,
    in90: in90.length,
    in90Cost: in90.reduce((n, b) => n + b.qty * b.unitCost, 0),
    in30: live.filter((b) => expiryBucket(b, today) === "in30").length,
    stockCost: live.reduce((n, b) => n + b.qty * b.unitCost, 0),
    stockSells: live.reduce((n, b) => n + b.qty * b.sellPrice, 0),
    batchesAll: batches.length,
    closed: batches.filter((b) => b.closed).length,
  }
}
let START: ReturnType<typeof sampleFigures> | null = null
const startFigures = () => {
  if (!START) {
    const products = mergeProducts(PRODUCTS, EMPTY)
    START = sampleFigures(aggregate(BATCHES, EMPTY, products, SALE_HISTORY), products, PHARMACY_TODAY)
  }
  return START
}

/** Products and Batches KPIs: the design's pharmacy-wide figures moved by exactly what the session changed in the sample. */
export function usePharmacyFigures() {
  const batches = usePharmacyBatches()
  const products = usePharmacyProducts()
  return React.useMemo(() => {
    const now = sampleFigures(batches, products, PHARMACY_TODAY)
    const st = startFigures()
    const d = (k: keyof typeof CATALOG) => Math.round(withDelta(CATALOG[k], now[k], st[k]))
    const expired = batches.filter((b) => !b.closed && b.qty > 0 && isExpired(b, PHARMACY_TODAY))
    return {
      products: d("products"),
      belowReorder: d("belowReorder"),
      in90: d("in90"),
      in90Cost: d("in90Cost"),
      in30: d("in30"),
      stockCost: d("stockCost"),
      stockSells: d("stockSells"),
      batchesAll: d("batchesAll"),
      closed: d("closed"),
      expired: expired.length,
      expiredCost: expired.reduce((n, b) => n + b.qty * b.unitCost, 0),
    }
  }, [batches, products])
}

/* ------------------------------------------------------------------ counter */

export const useCart = () => usePharmacyState().cart
/** The batch received last this session (product:batchNo), if any. */
export const useLastReceived = () => usePharmacyState().lastReceived
export const useHeldSales = () => usePharmacyState().held
/** Patient on the sale: Sara (insured, with RX-2612-0418) or a walk-in customer (no prescription, no insurance). */
export const coverOf = (patient: PatientId) => (patient === "sara" ? COUNTER_PATIENT.cover : 0)

function saveCart(cart: Cart) {
  load()
  commit({ ...state, cart })
}
/** The batches right now, outside React (actions). Stock rows come from the same store the hooks read (no copy). */
const batchesNow = () => {
  const products = mergeProducts(getStockProducts(), state)
  return aggregate(getStockRows(), state, products, [...SALE_HISTORY, ...sessionLines(state, getMoves(), products)])
}
/** The counter branch's batches right now (actions at the counter). */
const counterNow = () => atBranch(batchesNow(), PHARMACY_BRANCH)

/**
 * Add a product to the sale: one more pack on its line, or a new line on the recommended batch at that batch's price.
 * "maxOther" = the line's batch has no more packs but another batch of the product does (the counter offers Change batch).
 */
export function addToCart(productId: string): "added" | "none" | "max" | "maxOther" {
  load()
  const lines = state.cart.lines
  const have = lines.find((l) => l.productId === productId)
  const batches = counterNow()
  if (have) {
    const b = batches.find((x) => x.key === factKey(productId, have.batchNo))
    if (b && have.qty >= b.qty) return sellOrder(batches, productId, PHARMACY_TODAY).some((x) => x.key !== b.key && x.qty > 0) ? "maxOther" : "max"
    saveCart({ ...state.cart, lines: lines.map((l) => (l === have ? { ...l, qty: l.qty + 1 } : l)) })
    return "added"
  }
  const rec = recommendedBatch(batches, productId, PHARMACY_TODAY)
  if (!rec) return "none"
  saveCart({ ...state.cart, lines: [...lines, { productId, batchNo: rec.batchNo, qty: 1, unitPrice: rec.sellPrice }] })
  return "added"
}
export function setLineQty(productId: string, qty: number) {
  load()
  const lines = qty <= 0 ? state.cart.lines.filter((l) => l.productId !== productId) : state.cart.lines.map((l) => (l.productId === productId ? { ...l, qty } : l))
  saveCart({ ...state.cart, lines })
}
/** Change batch: the line moves to that batch (and its price); an override keeps its reason for the sale log. */
export function setLineBatch(productId: string, batch: PBatch, override?: CartLine["override"]) {
  load()
  saveCart({
    ...state.cart,
    lines: state.cart.lines.map((l) => (l.productId === productId ? { ...l, batchNo: batch.batchNo, unitPrice: batch.sellPrice, qty: Math.min(l.qty, batch.qty), override } : l)),
  })
}
export const clearCart = () => saveCart({ ...read().cart, lines: [] })
export const setPatient = (patient: PatientId) => saveCart({ ...read().cart, patient })

const saleNo = (n: number) => `S-2612-${String(n).padStart(4, "0")}`
/** Hold: the sale waits in Held sales; the counter starts a new one. Returns the held sale number and the new sale's. */
export function holdSale(): { held: string; next: string } {
  load()
  const c = state.cart
  const next = saleNo(state.seq)
  commit({ ...state, held: [...state.held, { ...c, at: `${PHARMACY_TODAY}T${new Date().toTimeString().slice(0, 5)}` }], cart: { saleId: next, patient: "walkin", lines: [] }, seq: state.seq + 1 })
  return { held: c.saleId, next }
}
/** New sale: an unfinished one is held first, so nothing is lost. Returns the sale held (if any) and the new sale's number. */
export function newSale(): { held?: string; next: string } {
  load()
  if (state.cart.lines.length) return holdSale()
  const next = saleNo(state.seq)
  commit({ ...state, cart: { saleId: next, patient: "walkin", lines: [] }, seq: state.seq + 1 })
  return { next }
}
/** Resume a held sale (the current one is held in its place when it has items). */
export function resumeSale(saleId: string) {
  load()
  const h = state.held.find((x) => x.saleId === saleId)
  if (!h) return
  const rest = state.held.filter((x) => x.saleId !== saleId)
  const held = state.cart.lines.length ? [...rest, { ...state.cart, at: `${PHARMACY_TODAY}T${new Date().toTimeString().slice(0, 5)}` }] : rest
  commit({ ...state, held, cart: { saleId: h.saleId, patient: h.patient, lines: h.lines } })
}

/** Takes `qty` packs off a batch's rows (home branch first) through the Stock store, as "sale" moves with the batch cost and the real price. */
function takeFromBatch(b: PBatch, qty: number, ref: string, unitPrice: number) {
  let left = qty
  for (const r of b.rows) {
    if (!left) break
    left -= sellFromBatch(r.id, Math.min(left, r.qty), ref, { unitCost: b.unitCost, unitPrice })
  }
}

/**
 * Take payment: every line is logged with its batch, that batch's cost and the price really paid (plus the override
 * reason, if any); the packs leave their batches; the counter moves to the next sale number. Returns what the patient paid.
 */
export function takePayment(products: Product[]): { saleId: string; paid: number; phone?: string } | null {
  load()
  const c = state.cart
  if (!c.lines.length) return null
  const batches = counterNow()
  const at = `${PHARMACY_TODAY}T${new Date().toTimeString().slice(0, 5)}`
  const lines: SaleLine[] = []
  for (const l of c.lines) {
    const b = batches.find((x) => x.key === factKey(l.productId, l.batchNo))
    if (!b || !isSellable(b, PHARMACY_TODAY)) continue
    const qty = Math.min(l.qty, b.qty)
    if (qty <= 0) continue
    takeFromBatch(b, qty, c.saleId, l.unitPrice)
    lines.push({ saleId: c.saleId, productId: l.productId, batchNo: l.batchNo, qty, unitCost: b.unitCost, unitPrice: l.unitPrice, at, override: l.override })
  }
  if (!lines.length) return null
  // The patient pays for what really left the shelf (a line clamped to what its batch still had is charged as clamped).
  const totals = cartTotals(
    lines.map((l) => {
      const p = products.find((x) => x.id === l.productId)
      return { qty: l.qty, unitPrice: l.unitPrice, vatRate: p?.vatRate ?? 0, rx: !!p?.rxOnly }
    }),
    coverOf(c.patient)
  )
  const s = state
  commit({ ...s, lines: [...s.lines, ...lines], cart: { saleId: saleNo(s.seq), patient: "walkin", lines: [] }, seq: s.seq + 1 })
  for (const l of lines.filter((x) => x.override)) {
    writeAudit({
      kind: "settings",
      where: "pharmacy",
      what: {
        en: `${c.saleId} · sold ${l.batchNo} instead of ${l.override!.skipped} · ${l.override!.reason}`,
        ar: `${c.saleId} · باع ${l.batchNo} بدل ${l.override!.skipped} · ${l.override!.reason}`,
      },
    })
  }
  return { saleId: c.saleId, paid: totals.pay, phone: c.patient === "sara" ? COUNTER_PATIENT.phone : undefined }
}

/* ------------------------------------------------------------------ batches */

export type NewBatch = { productId: string; supplierId: string; invoice?: string; batchNo: string; expiry: string; qty: number; unitCost: number; sellPrice: number; branch: BranchId }
/**
 * Receive batch: the batch goes into the Stock store (so Stock and Sales see it too) and joins the selling order
 * (FEFO→FIFO) with its own supplier, cost and price. The supplier invoice stays with Pharmacy.
 */
export function receiveBatch(n: NewBatch) {
  load()
  const b: Batch = {
    id: `${n.batchNo}@${n.branch}`,
    productId: n.productId,
    branch: n.branch,
    batchNo: n.batchNo,
    expiry: n.expiry,
    qty: n.qty,
    supplierId: n.supplierId,
    unitCost: n.unitCost,
    sellPrice: n.sellPrice,
    receivedAt: `${PHARMACY_TODAY}T${new Date().toTimeString().slice(0, 5)}`,
    receivedQty: n.qty,
  }
  receiveStockBatch(b)
  const key = factKey(n.productId, n.batchNo)
  commit({ ...state, lastReceived: key, invoices: n.invoice ? { ...state.invoices, [key]: n.invoice } : state.invoices })
  writeAudit({ where: "pharmacy", what: { en: `Received ${n.batchNo} · ${n.qty} packs`, ar: `استلم ${n.batchNo} · ${n.qty} علبة` } })
}
/** Is this batch number already in for the product? (Receive batch refuses a duplicate.) */
export const batchExists = (productId: string, batchNo: string) => batchesNow().some((b) => b.key === factKey(productId, batchNo.trim()))

/**
 * Write off (expired / damaged) or return to the supplier: what's left leaves stock. A write-off costs its packs at the batch
 * cost in P&L; a return gets a credit note, so it's no loss. The batch closes and stays in the history.
 */
export function closeBatches(keys: string[], kind: WriteOff["kind"]) {
  load()
  const batches = batchesNow()
  let s = state
  const at = `${PHARMACY_TODAY}T${new Date().toTimeString().slice(0, 5)}`
  for (const key of keys) {
    const b = batches.find((x) => x.key === key)
    if (!b || b.closed) continue
    const rec: WriteOff = { productId: b.productId, batchNo: b.batchNo, qty: b.qty, unitCost: b.unitCost, at, kind }
    for (const r of b.rows) writeOffBatch(r.id, kind === "returned", kind === "returned" ? "returned to supplier · credit note" : kind === "damaged" ? "damaged" : undefined)
    s = {
      ...s,
      writeOffs: kind === "returned" ? s.writeOffs : [...s.writeOffs, rec],
      returns: kind === "returned" ? [...s.returns, rec] : s.returns,
      closed: { ...s.closed, [key]: { ...b, qty: 0, closed: true, rows: b.rows.map((r) => ({ ...r, qty: 0 })) } },
    }
    writeAudit({
      where: "pharmacy",
      what:
        kind === "returned"
          ? { en: `Returned ${b.batchNo} to the supplier · ${b.qty} packs`, ar: `رجّع ${b.batchNo} للمورد · ${b.qty} علبة` }
          : { en: `Wrote off ${b.batchNo} · ${b.qty} packs`, ar: `أتلف ${b.batchNo} · ${b.qty} علبة` },
    })
  }
  commit(s)
}
/**
 * Discount (Batches & expiry): an offer price on one batch, worked out once from its own price; the counter sells that batch
 * at it. Refused (returns null) when the batch already has an offer or the price would go below its cost.
 */
export function setOffer(key: string): number | null {
  load()
  if (state.offers[key] !== undefined) return null
  const b = batchesNow().find((x) => x.key === key)
  if (!b) return null
  const price = offerPrice(b.basePrice, b.unitCost)
  if (price === null) return null
  commit({ ...state, offers: { ...state.offers, [key]: price } })
  return price
}

/* ------------------------------------------------------------------ products */

/** Add product: it goes into the one catalogue (Stock's), so Stock and Sales list it too; its first batch via Receive batch. */
export function addPharmacyProduct(p: Product, first?: NewBatch) {
  load()
  addStockProduct(p)
  commit({ ...state, addedIds: [p.id, ...(state.addedIds ?? []).filter((x) => x !== p.id)] })
  writeAudit({ where: "pharmacy", what: { en: `Added product ${p.name.en}`, ar: `أضاف منتج ${p.name.ar}` } })
  if (first) receiveBatch(first)
}
export const updatePharmacyProduct = (p: Product) => updateStockProduct(p)

/** A Bi from a product field (for names in toasts). */
export const biName = (p: Product | undefined, fallback: string): Bi => p?.short ?? { en: fallback, ar: fallback }
