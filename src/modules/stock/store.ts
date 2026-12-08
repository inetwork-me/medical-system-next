"use client"

import * as React from "react"

import {
  AREAS,
  BATCHES,
  BRANCH_NAME,
  COUNTS,
  NEXT_COUNT,
  NEXT_PO,
  NEXT_TRANSFER,
  PRODUCTS,
  PURCHASE_ORDERS,
  STOCK_TODAY,
  SUPPLIERS,
  TRANSFERS,
  type Batch,
  type BranchId,
  type CountLine,
  type POLine,
  type Product,
  type PurchaseOrder,
  type StockCount,
  type Supplier,
  type Transfer,
} from "./data"
import { postDispensed } from "@/modules/treasury/ledger/posting"
import { addDays, blockedForSale, branchStock, countNeedsApproval, fefo, isBlocked, needsPoApproval, poTotal, sellOrderCompare, type TakenBatch } from "./rules"

/**
 * Stock session store: the design's records with this session's changes (adjustments, write-offs, transfers, counts,
 * purchase orders, receipts, new products and suppliers), kept in sessionStorage like the other module stores. Every
 * quantity change is written as a stock move (sale · dispense · receive · transfer-out/in · adjust · writeoff · count), so
 * Sales and Reports read one history.
 */

export type MoveType = "sale" | "dispense" | "return" | "receive" | "transfer-out" | "transfer-in" | "adjust" | "writeoff" | "count"
/**
 * One stock movement. v16.0: a sale or dispense keeps the batch's cost (`unitCost`, when the batch has one) and the price
 * the line really sold at (`unitPrice`, when the caller knows it), so batch P&L reads straight from the moves.
 */
export type StockMove = { type: MoveType; productId: string; batchId: string; branch: BranchId; qty: number; reason?: string; by: string; at: string; ref?: string; unitCost?: number; unitPrice?: number }

type State = {
  /** Batch quantities changed this session, and batches that arrived (receipts, transfers into a branch without that batch). */
  batchQty: Record<string, number>
  addedBatches: Batch[]
  /** Written-off batches (gone from every list). */
  writtenOff: string[]
  products: Record<string, Product>
  addedProducts: Product[]
  transfers: Record<string, Transfer>
  addedTransfers: Transfer[]
  counts: Record<string, StockCount>
  addedCounts: StockCount[]
  /** Counts with a recount assigned (id → counter). */
  recounts: Record<string, string>
  pos: Record<string, PurchaseOrder>
  addedPos: PurchaseOrder[]
  addedSuppliers: Supplier[]
  moves: StockMove[]
  seq: { transfer: number; count: number; po: number }
}

const KEY = "ms.stock.session"
const EMPTY: State = {
  batchQty: {},
  addedBatches: [],
  writtenOff: [],
  products: {},
  addedProducts: [],
  transfers: {},
  addedTransfers: [],
  counts: {},
  addedCounts: [],
  recounts: {},
  pos: {},
  addedPos: [],
  addedSuppliers: [],
  moves: [],
  seq: { transfer: NEXT_TRANSFER, count: NEXT_COUNT, po: NEXT_PO },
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
const productsOf = merged(PRODUCTS, (x) => x.id, (s) => s.products, (s) => s.addedProducts)
const transfersOf = merged(TRANSFERS, (x) => x.id, (s) => s.transfers, (s) => s.addedTransfers)
const countsOf = merged(COUNTS, (x) => x.id, (s) => s.counts, (s) => s.addedCounts)
const posOf = merged(PURCHASE_ORDERS, (x) => x.id, (s) => s.pos, (s) => s.addedPos)
const suppliersOf = merged(SUPPLIERS, (x) => x.id, () => ({}), (s) => s.addedSuppliers)
let batchCache: { s: State; list: Batch[] } | null = null
function batchesOf(s: State): Batch[] {
  if (batchCache?.s === s) return batchCache.list
  const list = [...BATCHES, ...s.addedBatches]
    .filter((b) => !s.writtenOff.includes(b.id))
    .map((b) => (s.batchQty[b.id] === undefined ? b : { ...b, qty: s.batchQty[b.id] }))
  batchCache = { s, list }
  return list
}

function useSlice<T>(select: (s: State) => T): T {
  const snap = React.useSyncExternalStore(subscribe, read, serverState)
  return select(snap)
}

export const useProducts = () => useSlice(productsOf)
export const useProduct = (id: string) => useProducts().find((p) => p.id === id)
export const useBatches = () => useSlice(batchesOf)
export const useTransfers = () => useSlice(transfersOf)
export const useCounts = () => useSlice(countsOf)
export const usePurchaseOrders = () => useSlice(posOf)
export const usePurchaseOrder = (id: string) => usePurchaseOrders().find((p) => p.id === id)
export const useSuppliers = () => useSlice(suppliersOf)
export const useRecounts = () => useSlice((s) => s.recounts)
/** Every stock move this session (v16.0: Pharmacy reads sale and dispense moves for batch P&L). */
export const useMoves = () => useSlice((s) => s.moves)
export const getMoves = () => read().moves
/** The count the Counts tab opens: the one still open (running or paused), newest first. */
export const useCurrentCount = () => useCounts().find((c) => c.status === "running" || c.status === "paused" || c.status === "awaitingApproval")
export const getProducts = () => productsOf(read())
export const getBatches = () => batchesOf(read())
export const getPurchaseOrder = (id: string) => posOf(read()).find((p) => p.id === id)

/* ------------------------------------------------------------------ helpers */

const now = () => `${STOCK_TODAY}T${new Date().toTimeString().slice(0, 5)}`
const BY = "khaled"

/** Moves `qty` (negative = out) on a branch's batches: out in FEFO order, in onto the latest batch (or a new one). */
function applyQty(s: State, productId: string, branch: BranchId, qty: number, type: MoveType, extra: Partial<StockMove> = {}, incoming?: Pick<Batch, "batchNo" | "expiry">): State {
  const batchQty = { ...s.batchQty }
  const addedBatches = [...s.addedBatches]
  const moves = [...s.moves]
  const at = now()
  const mine = batchesOf(s).filter((b) => b.productId === productId && b.branch === branch)
  if (qty < 0) {
    let left = -qty
    for (const b of mine.filter((x) => !blockedForSale(x) && x.qty > 0).sort(sellOrderCompare)) {
      if (!left) break
      const take = Math.min(left, b.qty)
      batchQty[b.id] = b.qty - take
      left -= take
      moves.push({ type, productId, batchId: b.id, branch, qty: -take, by: BY, at, ...(b.unitCost !== undefined && { unitCost: b.unitCost }), ...extra })
    }
  } else if (qty > 0) {
    const want = incoming ? `${incoming.batchNo}@${branch}` : undefined
    const target = want ? mine.find((b) => b.id === want) : [...mine].filter((b) => !isBlocked(b)).sort(fefo).at(-1)
    if (target) batchQty[target.id] = target.qty + qty
    else {
      const batchNo = incoming?.batchNo ?? `B-${String(24600 + s.moves.length).padStart(5, "0")}`
      const nb: Batch = { id: `${batchNo}@${branch}`, productId, branch, batchNo, expiry: incoming?.expiry ?? addDays(STOCK_TODAY, 730), qty }
      addedBatches.push(nb)
    }
    moves.push({ type, productId, batchId: target?.id ?? `${incoming?.batchNo ?? "new"}@${branch}`, branch, qty, by: BY, at, ...extra })
  }
  return { ...s, batchQty, addedBatches, moves }
}

/* ------------------------------------------------------------------ products */

export type AdjustReason = "damaged" | "lost" | "found" | "sample"
/** Adjust stock (product page): the change goes on the branch's batches and is logged with its reason. */
export function adjustStock(productId: string, branch: BranchId, change: number, reason: AdjustReason, note?: string) {
  load()
  commit(applyQty(state, productId, branch, change, "adjust", { reason: note ? `${reason} · ${note}` : reason }))
}

export function addProduct(p: Product) {
  load()
  commit({ ...state, addedProducts: [p, ...state.addedProducts.filter((x) => x.id !== p.id)] })
}
export function updateProduct(p: Product) {
  load()
  if (state.addedProducts.some((x) => x.id === p.id)) commit({ ...state, addedProducts: state.addedProducts.map((x) => (x.id === p.id ? p : x)) })
  else commit({ ...state, products: { ...state.products, [p.id]: p } })
}

/* ------------------------------------------------------------------ batches */

/**
 * Write off (expired batch): its units leave stock, logged with the credit note request. `reason` (v16.0) overrides the
 * logged reason, e.g. Pharmacy's "returned to supplier · credit note" for a batch that hasn't expired.
 */
export function writeOffBatch(batchId: string, creditNote: boolean, reason?: string) {
  load()
  const b = batchesOf(state).find((x) => x.id === batchId)
  if (!b) return
  commit({
    ...state,
    writtenOff: [...state.writtenOff, batchId],
    moves: [...state.moves, { type: "writeoff", productId: b.productId, batchId, branch: b.branch, qty: -b.qty, reason: reason ?? (creditNote ? "expired · credit note asked" : "expired"), by: BY, at: now() }],
  })
}

/* ------------------------------------------------------------------ transfers */

export type NewTransfer = { productId: string; from: BranchId; to: BranchId; qty: number; batchNo?: string; coldBox: boolean }
/** New transfer: stock leaves the sender now; the receiver gets it only when they confirm. Returns the transfer number. */
export function sendNewTransfer(t: NewTransfer): string {
  load()
  const id = `TR-2611-${String(state.seq.transfer).padStart(3, "0")}`
  const tr: Transfer = { id, ...t, status: "onTheWay", at: now() }
  let s = { ...state, addedTransfers: [tr, ...state.addedTransfers], seq: { ...state.seq, transfer: state.seq.transfer + 1 } }
  s = takeFromBatch(s, t.productId, t.from, t.qty, t.batchNo, id)
  commit(s)
  return id
}
/** Out of one batch when it's named (the transfer's batch), else FEFO. */
function takeFromBatch(s: State, productId: string, branch: BranchId, qty: number, batchNo: string | undefined, ref: string): State {
  const b = batchNo ? batchesOf(s).find((x) => x.id === `${batchNo}@${branch}`) : undefined
  if (b && b.qty >= qty) {
    return {
      ...s,
      batchQty: { ...s.batchQty, [b.id]: b.qty - qty },
      moves: [...s.moves, { type: "transfer-out", productId, batchId: b.id, branch, qty: -qty, by: BY, at: now(), ref }],
    }
  }
  return applyQty(s, productId, branch, -qty, "transfer-out", { ref })
}
/** A requested transfer goes out (the sender sends it). */
export function sendRequestedTransfer(id: string) {
  load()
  const tr = transfersOf(state).find((x) => x.id === id)
  if (!tr || tr.status !== "requested") return
  const s = takeFromBatch(state, tr.productId, tr.from, tr.qty, tr.batchNo, id)
  commit({ ...s, transfers: { ...s.transfers, [id]: { ...tr, status: "onTheWay", at: now() } } })
}
/** The receiving branch confirms: the units enter its stock on the same batch and expiry. */
export function confirmTransfer(id: string) {
  load()
  const tr = transfersOf(state).find((x) => x.id === id)
  if (!tr || tr.status !== "onTheWay") return
  const src = [...BATCHES, ...state.addedBatches].find((b) => b.productId === tr.productId && b.batchNo === tr.batchNo)
  const s = applyQty(state, tr.productId, tr.to, tr.qty, "transfer-in", { ref: id }, src ? { batchNo: src.batchNo, expiry: src.expiry } : undefined)
  commit({ ...s, transfers: { ...s.transfers, [id]: { ...tr, status: "received", receivedBy: { en: "Khaled", ar: "خالد" }, at: now() } } })
}

/* ------------------------------------------------------------------ counts */

function saveCount(c: StockCount) {
  load()
  if (state.addedCounts.some((x) => x.id === c.id)) commit({ ...state, addedCounts: state.addedCounts.map((x) => (x.id === c.id ? c : x)) })
  else commit({ ...state, counts: { ...state.counts, [c.id]: c } })
}
export function pauseCount(id: string, paused: boolean) {
  const c = countsOf(read()).find((x) => x.id === id)
  if (c) saveCount({ ...c, status: paused ? "paused" : "running" })
}
export function assignRecount(id: string, counter: string) {
  load()
  commit({ ...state, recounts: { ...state.recounts, [id]: counter } })
}
/**
 * Finish count: with "Update stock", each listed difference goes on the branch's stock as a count move. Differences over
 * SAR 500 wait for the branch manager first. Returns the count's new status.
 */
export function finishCount(id: string, update: boolean): StockCount["status"] {
  load()
  const c = countsOf(state).find((x) => x.id === id)
  if (!c) return "running"
  const needs = countNeedsApproval(c, productsOf(state))
  let s = state
  if (update && !needs) {
    for (const l of c.lines) {
      if (l.counted === undefined || l.counted === l.system) continue
      s = applyQty(s, l.productId, c.branch, l.counted - l.system, "count", { ref: id })
    }
  }
  const next: StockCount = { ...c, status: needs ? "awaitingApproval" : "finished" }
  const inAdded = s.addedCounts.some((x) => x.id === id)
  commit({ ...s, ...(inAdded ? { addedCounts: s.addedCounts.map((x) => (x.id === id ? next : x)) } : { counts: { ...s.counts, [id]: next } }) })
  return next.status
}
export type NewCount = { branch: BranchId; areaId: string; counters: string[]; blind: boolean }
/** Start a count: every product the branch keeps becomes a line (system = its stock now); nothing counted yet. */
export function startCount(n: NewCount): string {
  load()
  const area = AREAS.find((a) => a.id === n.areaId) ?? AREAS[0]
  const id = `CNT-2611-${String(state.seq.count).padStart(3, "0")}`
  const batches = batchesOf(state)
  const lines: CountLine[] = productsOf(state)
    .filter((p) => batches.some((b) => b.productId === p.id && b.branch === n.branch))
    .map((p) => ({ productId: p.id, system: branchStock(batches, p.id, n.branch) }))
  const c: StockCount = {
    id,
    branch: n.branch,
    area: area.name,
    areaTitle: area.title(BRANCH_NAME[n.branch]),
    blind: n.blind,
    counters: n.counters,
    total: area.items,
    counted: 0,
    lines,
    hidden: { items: 0, value: 0 },
    status: "running",
    startedAt: now(),
  }
  commit({ ...state, addedCounts: [c, ...state.addedCounts], seq: { ...state.seq, count: state.seq.count + 1 } })
  return id
}

/* ------------------------------------------------------------------ purchasing */

function savePo(po: PurchaseOrder) {
  load()
  if (state.addedPos.some((x) => x.id === po.id)) commit({ ...state, addedPos: state.addedPos.map((x) => (x.id === po.id ? po : x)) })
  else commit({ ...state, pos: { ...state.pos, [po.id]: po } })
}
export type NewPo = { supplierId: string; branch: BranchId; lines: POLine[]; eta: string; draftId?: string }
/**
 * Send to supplier (New purchase order): an existing draft is sent as it is; otherwise a new order is made. Over SAR 15,000
 * it waits for the pharmacy manager. Returns the order and whether it went for approval.
 */
export function sendPurchaseOrder(n: NewPo): { id: string; approval: boolean } {
  load()
  const approval = needsPoApproval(poTotal(n))
  const status = approval ? "awaitingApproval" : "sent"
  const draft = n.draftId ? posOf(state).find((x) => x.id === n.draftId) : undefined
  if (draft && draft.supplierId === n.supplierId && draft.branch === n.branch) {
    savePo({ ...draft, status, eta: n.eta })
    return { id: draft.id, approval }
  }
  const id = `PO-2611-${String(state.seq.po).padStart(3, "0")}`
  const po: PurchaseOrder = { id, supplierId: n.supplierId, branch: n.branch, status, lines: n.lines, createdAt: now(), eta: n.eta }
  commit({ ...state, addedPos: [po, ...state.addedPos], seq: { ...state.seq, po: state.seq.po + 1 } })
  return { id, approval }
}
/** Receive delivery (a sent order): every line is scanned in as ordered, with the batch and expiry from its GS1 barcode. */
export function startReceiving(id: string) {
  const po = posOf(read()).find((x) => x.id === id)
  if (!po) return
  const lines = po.lines.map((l, i) => ({ ...l, received: l.ordered, batchNo: l.batchNo ?? `B-${24700 + i}`, expiry: l.expiry ?? addDays(STOCK_TODAY, 600 + i * 30) }))
  savePo({ ...po, lines, pendingDelivery: true, deliveryNote: po.deliveryNote ?? `DN-${77500 + Number(id.slice(-3))}` })
}
/**
 * Confirm receipt: the received units go into the branch's stock on their batches; the order stays open for a back-order
 * when asked (else it closes as received). The supplier bill goes to Billing › Supplier bills.
 */
export function confirmReceipt(id: string, keepOpen: boolean) {
  load()
  const po = posOf(state).find((x) => x.id === id)
  if (!po || !po.pendingDelivery) return
  let s = state
  for (const l of po.lines) {
    if (!l.productId || !l.received) continue
    s = applyQty(s, l.productId, po.branch, l.received, "receive", { ref: id }, l.batchNo ? { batchNo: l.batchNo, expiry: l.expiry ?? addDays(STOCK_TODAY, 730) } : undefined)
  }
  const short = po.lines.some((l) => (l.received ?? 0) < l.ordered)
  const next: PurchaseOrder = { ...po, pendingDelivery: false, status: short && keepOpen ? "partlyReceived" : "received" }
  const inAdded = s.addedPos.some((x) => x.id === id)
  commit({ ...s, ...(inAdded ? { addedPos: s.addedPos.map((x) => (x.id === id ? next : x)) } : { pos: { ...s.pos, [id]: next } }) })
}

export function addSupplier(sp: Supplier) {
  load()
  commit({ ...state, addedSuppliers: [sp, ...state.addedSuppliers] })
}

/* ------------------------------------------------------------------ Sales (counter, pharmacy, online orders) */

/**
 * Takes sold or dispensed items off a branch, nearest expiry first; expired batches are never used. Returns, per line, the
 * batches it came from with their cost (v16.0: when the batch has one) so the sale line can keep `batchId` and `unitCost`.
 * `unitPrice` (optional) is the price the line really sold at; it goes on the stock moves.
 */
export function takeStock(lines: { productId: string; qty: number; unitPrice?: number }[], branch: BranchId, type: "sale" | "dispense", ref: string): TakenBatch[][] {
  load()
  let s = state
  const taken: TakenBatch[][] = []
  for (const l of lines) {
    const before = s.moves.length
    if (l.qty > 0) s = applyQty(s, l.productId, branch, -l.qty, type, { ref, ...(l.unitPrice !== undefined && { unitPrice: l.unitPrice }) })
    taken.push(s.moves.slice(before).map((m) => ({ batchId: m.batchId, qty: -m.qty, unitCost: m.unitCost })))
  }
  commit(s)
  // v15.1: medicines dispensed post at cost to the general ledger (Dr 5201 · Cr 1151).
  if (type === "dispense") {
    const cost = lines.reduce((n, l) => n + Math.max(0, l.qty) * (PRODUCTS.find((p) => p.id === l.productId)?.prices.cost ?? 0), 0)
    if (cost > 0) postDispensed({ ref, cost })
  }
  return taken
}
export type { TakenBatch }

/** A returned, unopened item goes back on the shelf (logged against its receipt). */
export function returnStock(productId: string, branch: BranchId, qty: number, ref: string) {
  load()
  commit(applyQty(state, productId, branch, qty, "return", { ref }))
}

/** Sellable units at a branch: batches that are not expired. */
export const sellable = (batches: Batch[], productId: string, branch: BranchId) =>
  batches.filter((b) => b.productId === productId && b.branch === branch && !blockedForSale(b)).reduce((n, b) => n + b.qty, 0)

/** Home visit (Appointments v13.0): the nurse gave one dose from the batch she picked; logged against the visit. */
export function dispenseFromBatch(batchId: string, qty: number, ref: string) {
  load()
  const b = batchesOf(state).find((x) => x.id === batchId)
  if (!b || qty <= 0) return false
  const take = Math.min(qty, b.qty)
  commit({
    ...state,
    batchQty: { ...state.batchQty, [b.id]: b.qty - take },
    moves: [...state.moves, { type: "dispense", productId: b.productId, batchId: b.id, branch: b.branch, qty: -take, by: BY, at: now(), ref }],
  })
  return true
}

/* ------------------------------------------------------------------ v16.0 Pharmacy (one set of batches for Stock, Sales and Pharmacy) */

/**
 * Receive batch (Pharmacy): a new batch arrives with its own supplier, cost, price and expiry and joins the selling order
 * (FEFO→FIFO). Logged as a receive move. An existing row with the same id gets the packs added instead.
 */
export function receiveBatch(b: Batch) {
  load()
  const have = batchesOf(state).find((x) => x.id === b.id)
  const move: StockMove = { type: "receive", productId: b.productId, batchId: b.id, branch: b.branch, qty: b.qty, by: BY, at: now(), unitCost: b.unitCost }
  if (have) commit({ ...state, batchQty: { ...state.batchQty, [b.id]: have.qty + b.qty }, moves: [...state.moves, move] })
  else commit({ ...state, addedBatches: [...state.addedBatches, { ...b, receivedAt: b.receivedAt ?? now(), receivedQty: b.receivedQty ?? b.qty }], moves: [...state.moves, move] })
}

/**
 * Sell from one named batch (Pharmacy counter): the packs leave that batch and a "sale" move keeps the batch cost and the
 * real price. Returns the packs taken (0 when the batch is unknown, empty, closed or expired).
 */
export function sellFromBatch(batchId: string, qty: number, ref: string, money: { unitCost?: number; unitPrice?: number } = {}): number {
  load()
  const b = batchesOf(state).find((x) => x.id === batchId)
  if (!b || qty <= 0 || blockedForSale(b)) return 0
  const take = Math.min(qty, b.qty)
  if (!take) return 0
  const unitCost = money.unitCost ?? b.unitCost
  commit({
    ...state,
    batchQty: { ...state.batchQty, [b.id]: b.qty - take },
    moves: [
      ...state.moves,
      { type: "sale", productId: b.productId, batchId: b.id, branch: b.branch, qty: -take, by: BY, at: now(), ref, ...(unitCost !== undefined && { unitCost }), ...(money.unitPrice !== undefined && { unitPrice: money.unitPrice }) },
    ],
  })
  return take
}
