import type { Bi } from "@/lib/mock/bi"
import type { Batch, BranchId, Product } from "@/modules/stock/data"

/*
 * Pharmacy (design v16.0, Figma file 6 · page "Pharmacy"). Products and batches are the Stock store's (one catalogue, one
 * set of batches); this file only adds what Pharmacy needs on top, merged at read time in ./store.ts:
 *  - the medicines the Pharmacy designs show that the Stock sample doesn't hold (Augmentin, Panadol Extra, Ventolin …),
 *  - per-batch money and receiving facts (supplier, cost, price, received date / qty, invoice) keyed by batch number,
 *  - the sale-line history (every line keeps its batch, its batch cost and the real price), write-offs,
 *  - the catalogue-wide design figures (412 products, 96 batches, P&L last 30 days …) that the session's changes move.
 * Demo clock: Tue 8 Dec 2026 (27 Jumada II 1448), the counter at Olaya; the viewer is Reem Alharbi, pharmacist.
 */

export const PHARMACY_TODAY = "2026-12-08"
export const PHARMACY_BRANCH: BranchId = "olaya"
/** Batches that expire within this many days get the amber "Expires soon" chip and join the "Sell soon" list. */
export const SELL_SOON_DAYS = 90
/** P&L, Products "· 30 days" and the Suppliers margin look back this many days. */
export const WINDOW_DAYS = 30

/* ------------------------------------------------------------------ products the Stock sample doesn't hold */

const R = (point: number, qty: number) => ({ olaya: { point, qty }, malaz: { point, qty }, jeddah: { point, qty } })
function P(
  id: string,
  sku: string,
  name: [string, string],
  short: [string, string],
  o: { sub: Bi; category?: Product["category"]; rx: boolean; vat?: 0 | 15; price: number; cost: number; supplier: string; lead: number; cold?: boolean; max?: number; sold30: number; reorder: [number, number] }
): Product {
  return {
    id,
    sku,
    gtin: `6281234${sku}`,
    name: { en: name[0], ar: name[1] },
    short: { en: short[0], ar: short[1] },
    category: o.category ?? "medicines",
    sub: o.sub,
    rxOnly: o.rx,
    controlled: false,
    coldChain: !!o.cold,
    vatRate: o.vat ?? 0,
    prices: { counter: o.price, online: o.price, business: o.price, cost: o.cost },
    sfdaMaxPrice: o.max,
    reorder: R(o.reorder[0], o.reorder[1]),
    suppliers: [{ supplierId: o.supplier, cost: o.cost, leadDays: o.lead, main: true }],
    sold30: o.sold30,
  }
}

export const PHARMACY_PRODUCTS: Product[] = [
  P("augmentin-1g", "100877", ["Augmentin 1 g · 14 tablets", "أوجمنتين 1 جم · 14 حبة"], ["Augmentin 1 g", "أوجمنتين 1 جم"], { sub: { en: "Antibiotics", ar: "مضادات حيوية" }, rx: true, price: 46.75, cost: 31.4, supplier: "najd", lead: 3, max: 52, sold30: 60, reorder: [20, 60] }),
  P("panadol-extra-24", "100412", ["Panadol Extra · 24 tablets", "بنادول إكسترا · 24 حبة"], ["Panadol Extra", "بنادول إكسترا"], { sub: { en: "Pain relief", ar: "مسكنات" }, rx: false, vat: 15, price: 9.5, cost: 5.6, supplier: "gulf", lead: 2, sold30: 96, reorder: [60, 200] }),
  P("ventolin-100", "100733", ["Ventolin inhaler 100 mcg", "بخاخ فنتولين 100 مكغ"], ["Ventolin inhaler", "بخاخ فنتولين"], { sub: { en: "Respiratory", ar: "الجهاز التنفسي" }, rx: true, price: 24.1, cost: 17.9, supplier: "redsea", lead: 5, max: 27, sold30: 14, reorder: [10, 30] }),
  P("lantus-solostar", "100881", ["Lantus SoloStar pen 100 IU/ml", "قلم لانتوس سولوستار 100 وحدة/مل"], ["Lantus SoloStar", "لانتوس سولوستار"], { sub: { en: "Diabetes", ar: "السكري" }, category: "diabetes", rx: true, price: 54, cost: 39.8, supplier: "medico", lead: 4, cold: true, max: 61, sold30: 22, reorder: [10, 30] }),
  P("glucophage-500", "100544", ["Glucophage 500 mg · 50 tablets", "جلوكوفاج 500 ملغ · 50 حبة"], ["Glucophage 500 mg", "جلوكوفاج 500 ملغ"], { sub: { en: "Diabetes", ar: "السكري" }, category: "diabetes", rx: true, price: 13.25, cost: 8.2, supplier: "najd", lead: 3, max: 15, sold30: 60, reorder: [40, 120] }),
  P("amlodipine-10", "100248", ["Amlodipine 10 mg · 30 tablets", "أملوديبين 10 ملغ · 30 حبة"], ["Amlodipine 10 mg", "أملوديبين 10 ملغ"], { sub: { en: "Heart", ar: "القلب" }, rx: true, price: 24, cost: 15.2, supplier: "gulf", lead: 2, max: 32.5, sold30: 40, reorder: [20, 60] }),
]

/** The order the Products list and the counter search show first (as drawn); the rest of the catalogue follows. */
export const DESIGN_ORDER = ["amlodipine-5", "augmentin-1g", "panadol-extra-24", "ventolin-100", "lantus-solostar", "glucophage-500", "vitamin-d3-50000", "amlodipine-10"]

/** Product page facts Stock doesn't keep: the most packs one prescription may take. */
export const MAX_PER_RX: Record<string, number> = { "amlodipine-5": 3, "amlodipine-10": 3, "augmentin-1g": 1, "ventolin-100": 2, "lantus-solostar": 5, "glucophage-500": 3 }

/* ------------------------------------------------------------------ batches */

/** Money and receiving facts per batch number (product + batch no.). */
export type BatchFacts = Partial<Pick<Batch, "supplierId" | "unitCost" | "sellPrice" | "receivedAt" | "receivedQty" | "closed">> & {
  /** Supplier invoice the batch came on ("INV MS-20931"). */
  invoice?: string
  /** Design's suggested action on the Batches list (Return to supplier · Discount · Transfer); else it's worked out. */
  action?: "return" | "discount" | "transfer"
  /** Expiry as printed on the pack when Stock's record differs (none today; kept for receipts). */
}
export const factKey = (productId: string, batchNo: string) => `${productId}:${batchNo}`

/** Amlodipine 5 mg (Stock's batches, as drawn on the product page) and the other Stock batches the designs name. */
export const BATCH_FACTS: Record<string, BatchFacts> = {
  [factKey("amlodipine-5", "B-23655")]: { supplierId: "medico", unitCost: 11.6, sellPrice: 18.5, receivedAt: "2026-02-14", receivedQty: 300, invoice: "MS-20931" },
  [factKey("amlodipine-5", "B-24117")]: { supplierId: "gulf", unitCost: 11.2, sellPrice: 18.5, receivedAt: "2026-08-03", receivedQty: 240, invoice: "GPD-77104" },
  [factKey("amlodipine-5", "B-24390")]: { supplierId: "gulf", unitCost: 10.9, sellPrice: 18.5, receivedAt: "2026-10-30", receivedQty: 100, invoice: "GPD-77588" },
}

/** Batches only the Pharmacy designs show (Stock doesn't hold them yet). Same Batch shape, home branch Olaya. */
const PB = (productId: string, batchNo: string, expiry: string, qty: number, f: BatchFacts & { branch?: BranchId }): Batch & BatchFacts => ({
  id: `${batchNo}@${f.branch ?? "olaya"}`,
  productId,
  branch: f.branch ?? "olaya",
  batchNo,
  expiry,
  qty,
  ...f,
})

export const PHARMACY_BATCHES: (Batch & BatchFacts)[] = [
  // Amlodipine 5 mg · the closed Red Sea batch (150 sold, 50 written off when it expired).
  PB("amlodipine-5", "B-22980", "2026-10-31", 0, { branch: "malaz", supplierId: "redsea", unitCost: 12, sellPrice: 17, receivedAt: "2025-11-02", receivedQty: 200, invoice: "RSP-5521", closed: true }),
  PB("amlodipine-10", "B-24480", "2027-07-31", 60, { supplierId: "gulf", unitCost: 15.2, sellPrice: 24, receivedAt: "2026-09-14", receivedQty: 100, invoice: "GPD-77390" }),
  PB("amlodipine-10", "B-24610", "2028-01-31", 36, { supplierId: "gulf", unitCost: 15.4, sellPrice: 24, receivedAt: "2026-11-20", receivedQty: 36, invoice: "GPD-77862" }),
  PB("augmentin-1g", "A-1903", "2027-01-10", 22, { supplierId: "najd", unitCost: 31.4, sellPrice: 46.75, receivedAt: "2026-10-23", receivedQty: 52, invoice: "NMT-4410" }),
  PB("augmentin-1g", "B-24502", "2027-09-30", 42, { supplierId: "najd", unitCost: 31.1, sellPrice: 46.75, receivedAt: "2026-11-12", receivedQty: 72, invoice: "NMT-4467" }),
  PB("panadol-extra-24", "P-87005", "2027-03-05", 40, { supplierId: "gulf", unitCost: 5.4, sellPrice: 9.5, receivedAt: "2026-01-03", receivedQty: 96, invoice: "GPD-74120" }),
  PB("panadol-extra-24", "P-88120", "2027-09-30", 80, { supplierId: "gulf", unitCost: 5.6, sellPrice: 9.5, receivedAt: "2026-09-02", receivedQty: 120, invoice: "GPD-77260" }),
  PB("panadol-extra-24", "P-88410", "2027-12-31", 60, { supplierId: "medico", unitCost: 5.7, sellPrice: 9.5, receivedAt: "2026-10-18", receivedQty: 60, invoice: "MS-21480" }),
  PB("panadol-extra-24", "P-88902", "2028-03-31", 30, { supplierId: "gulf", unitCost: 5.8, sellPrice: 9.5, receivedAt: "2026-11-29", receivedQty: 30, invoice: "GPD-77940" }),
  PB("ventolin-100", "V-1187", "2026-12-31", 6, { supplierId: "redsea", unitCost: 17.9, sellPrice: 24.1, receivedAt: "2026-08-24", receivedQty: 20, invoice: "RSP-5790", action: "return" }),
  PB("ventolin-100", "V-1022", "2026-11-30", 4, { supplierId: "redsea", unitCost: 17.9, sellPrice: 24.1, receivedAt: "2026-05-12", receivedQty: 30, invoice: "RSP-5610" }),
  PB("lantus-solostar", "L-54870", "2027-03-06", 8, { supplierId: "medico", unitCost: 39.8, sellPrice: 54, receivedAt: "2026-09-22", receivedQty: 20, invoice: "MS-21102", action: "transfer" }),
  PB("lantus-solostar", "L-55021", "2027-04-30", 20, { supplierId: "medico", unitCost: 39.8, sellPrice: 54, receivedAt: "2026-10-26", receivedQty: 30, invoice: "MS-21516" }),
  PB("lantus-solostar", "L-55190", "2027-08-31", 14, { supplierId: "medico", unitCost: 40.2, sellPrice: 54, receivedAt: "2026-11-24", receivedQty: 14, invoice: "MS-21877" }),
  PB("glucophage-500", "G-29110", "2026-11-30", 40, { supplierId: "najd", unitCost: 8.51, sellPrice: 13.25, receivedAt: "2025-12-10", receivedQty: 120, invoice: "NMT-3982" }),
  PB("glucophage-500", "G-30914", "2027-12-31", 150, { supplierId: "najd", unitCost: 8.2, sellPrice: 13.25, receivedAt: "2026-11-06", receivedQty: 210, invoice: "NMT-4459" }),
  PB("vitamin-d3-50000", "D-7712", "2027-02-15", 6, { supplierId: "redsea", unitCost: 14, sellPrice: 28, receivedAt: "2026-09-11", receivedQty: 20, invoice: "RSP-5822", action: "discount" }),
]

/* ------------------------------------------------------------------ sale lines and write-offs */

/** One sold line: the batch it left, that batch's cost and the real price paid (after offers or a manual change). */
export type SaleLine = {
  saleId: string
  productId: string
  batchNo: string
  qty: number
  unitCost: number
  unitPrice: number
  at: string
  /** Picked another batch than the recommended one: why, and the batch it skipped (that one stays first in line). */
  override?: { reason: string; skipped: string }
}
export type WriteOff = { productId: string; batchNo: string; qty: number; unitCost: number; at: string; kind: "expired" | "damaged" | "returned" }

const S = (saleId: string, productId: string, batchNo: string, qty: number, unitPrice: number, unitCost: number, at: string): SaleLine => ({ saleId, productId, batchNo, qty, unitPrice, unitCost, at })

/**
 * History as drawn: Amlodipine B-23655 180 sold · avg 17.90, B-24117 104 · avg 18.35, B-24390 12 · 18.50 (all within the last
 * 30 days, 296 packs) and the closed B-22980 150 · avg 14.20 (sold before it expired).
 */
export const SALE_HISTORY: SaleLine[] = [
  S("S-2610-0412", "amlodipine-5", "B-22980", 100, 17, 12, "2026-08-20T10:15"),
  S("S-2610-0588", "amlodipine-5", "B-22980", 50, 8.6, 12, "2026-10-12T12:40"),
  S("S-2611-0102", "amlodipine-5", "B-23655", 60, 18.5, 11.6, "2026-11-10T09:20"),
  S("S-2611-0240", "amlodipine-5", "B-23655", 30, 14.9, 11.6, "2026-11-16T11:05"),
  S("S-2611-0391", "amlodipine-5", "B-23655", 50, 18.5, 11.6, "2026-11-23T17:30"),
  S("S-2612-0041", "amlodipine-5", "B-23655", 40, 18.5, 11.6, "2026-12-02T10:10"),
  S("S-2611-0118", "amlodipine-5", "B-24117", 56, 18.5, 11.2, "2026-11-11T13:25"),
  S("S-2611-0302", "amlodipine-5", "B-24117", 40, 18.5, 11.2, "2026-11-19T16:00"),
  S("S-2612-0066", "amlodipine-5", "B-24117", 8, 16.55, 11.2, "2026-12-04T19:45"),
  S("S-2612-0120", "amlodipine-5", "B-24390", 12, 18.5, 10.9, "2026-12-06T10:30"),
  S("S-2611-0150", "amlodipine-10", "B-24480", 40, 24, 15.2, "2026-11-14T12:00"),
  S("S-2611-0166", "augmentin-1g", "A-1903", 24, 46.75, 31.4, "2026-11-15T10:00"),
  S("S-2612-0012", "augmentin-1g", "A-1903", 6, 39.7, 31.4, "2026-12-01T18:20"),
  S("S-2611-0280", "augmentin-1g", "B-24502", 24, 46.75, 31.1, "2026-11-18T09:45"),
  S("S-2612-0090", "augmentin-1g", "B-24502", 6, 45, 31.1, "2026-12-05T11:15"),
  S("S-2611-0133", "panadol-extra-24", "P-87005", 48, 9.5, 5.4, "2026-11-12T15:10"),
  S("S-2612-0024", "panadol-extra-24", "P-87005", 8, 7.4, 5.4, "2026-12-01T20:05"),
  S("S-2611-0350", "panadol-extra-24", "P-88120", 40, 9.5, 5.6, "2026-11-21T14:35"),
  S("S-2611-0210", "ventolin-100", "V-1187", 14, 22.4, 17.9, "2026-11-17T10:50"),
  S("S-2611-0198", "lantus-solostar", "L-54870", 12, 54, 39.8, "2026-11-16T09:30"),
  S("S-2612-0058", "lantus-solostar", "L-55021", 10, 53, 39.8, "2026-12-03T12:10"),
  S("S-2611-0330", "glucophage-500", "G-30914", 60, 13.25, 8.2, "2026-11-20T11:40"),
  S("S-2611-0255", "vitamin-d3-50000", "D-7712", 14, 27.5, 14, "2026-11-18T17:15"),
]

export const WRITE_OFF_HISTORY: WriteOff[] = [{ productId: "amlodipine-5", batchNo: "B-22980", qty: 50, unitCost: 12, at: "2026-11-02T09:00", kind: "expired" }]

/* ------------------------------------------------------------------ catalogue-wide design figures (moved by the session) */

/** Products tab KPIs and Batches tab counts: the whole pharmacy, not just the sample. */
export const CATALOG = {
  products: 412,
  belowReorder: 38,
  in90: 23,
  in90Cost: 4310,
  in30: 4,
  stockCost: 186420,
  stockSells: 291060,
  batchesAll: 96,
  closed: 41,
}

/** Profit & loss · last 30 days (design): revenue 79,240 · cost of sold 52,180 · write-offs 2,180 (18 batches) · 3,912 packs. */
export const PNL_30 = { revenue: 79240, cost: 52180, writeOffs: 2180, writeOffBatches: 18, packs: 3912, batches: 96, marginUpPts: 2.1 }
/** Profit by week (last 30 days, after write-offs); week 5 is in progress. Sums to the profit KPI. */
export const PNL_WEEKS = [4920, 5610, 6140, 5280, 2930]
/** By supplier · last 30 days (design): profit, batches, margin; Red Sea also wrote off SAR 1,130. */
export const PNL_SUPPLIERS: { supplierId: string; profit: number; batches: number; revenue: number; writeOffs: number }[] = [
  { supplierId: "gulf", profit: 9420.6, batches: 14, revenue: 28461, writeOffs: 420 },
  { supplierId: "medico", profit: 7880.1, batches: 11, revenue: 25585, writeOffs: 380 },
  { supplierId: "najd", profit: 6102.4, batches: 9, revenue: 17948, writeOffs: 250 },
  { supplierId: "redsea", profit: 1476.9, batches: 6, revenue: 8115, writeOffs: 1130 },
]
/** By batch: rows the table shows (the design's top movers and losses), in this order. */
export const PNL_BATCH_ROWS = [
  ["amlodipine-5", "B-23655"],
  ["amlodipine-5", "B-24117"],
  ["augmentin-1g", "B-24502"],
  ["augmentin-1g", "A-1903"],
  ["panadol-extra-24", "P-87005"],
  ["ventolin-100", "V-1022"],
  ["glucophage-500", "G-29110"],
]

/* ------------------------------------------------------------------ suppliers (contact for the Suppliers tab) */

export const SUPPLIER_CONTACT: Record<string, { person: Bi; phone: string }> = {
  gulf: { person: { en: "Fahad Alsubaie", ar: "فهد السبيعي" }, phone: "+966 11 464 2210" },
  medico: { person: { en: "Huda Alrashid", ar: "هدى الراشد" }, phone: "+966 11 218 9034" },
  najd: { person: { en: "Saad Almutairi", ar: "سعد المطيري" }, phone: "+966 11 405 7718" },
  redsea: { person: { en: "Omar Bakheet", ar: "عمر بخيت" }, phone: "+966 12 662 3045" },
  vision: { person: { en: "Lina Haddad", ar: "لينا حداد" }, phone: "+966 11 290 4412" },
  derma: { person: { en: "Rana Alotaibi", ar: "رنا العتيبي" }, phone: "+966 11 478 5521" },
}

/* ------------------------------------------------------------------ counter */

export type PatientId = "sara" | "walkin"
export const COUNTER_PATIENT = {
  id: "sara" as const,
  name: { en: "Sara Alqahtani", ar: "سارة القحطاني" },
  initials: { en: "SA", ar: "SA" },
  mrn: "100482",
  age: 34,
  phone: "+966 55 218 4410",
  rx: "RX-2612-0418",
  /** Products on the prescription (2 of 2 Rx items in the sale). */
  rxItems: ["amlodipine-5", "augmentin-1g"],
  doctor: { en: "Dr. Khaled Mansour", ar: "د. خالد منصور" },
  /** Insurance pays this share of prescription items. */
  cover: 0.8,
}

export type CartLine = { productId: string; batchNo: string; qty: number; unitPrice: number; override?: { reason: string; skipped: string } }
export type Cart = { saleId: string; patient: PatientId; lines: CartLine[] }
export type HeldSale = Cart & { at: string }

export const FIRST_SALE = "S-2612-0187"
export const NEXT_SALE_SEQ = 188
export const HELD_SALES: HeldSale[] = [
  { saleId: "S-2612-0185", patient: "walkin", at: `${PHARMACY_TODAY}T10:12`, lines: [{ productId: "panadol-extra-24", batchNo: "P-87005", qty: 1, unitPrice: 9.5 }] },
  { saleId: "S-2612-0186", patient: "walkin", at: `${PHARMACY_TODAY}T10:41`, lines: [{ productId: "vitamin-d3-50000", batchNo: "D-7712", qty: 1, unitPrice: 28 }] },
]

/** Reasons for picking another batch than the recommended one (Change batch dialog). `{batch}` = the batch picked. */
export const OVERRIDE_REASONS = ["packInHand", "patientAsked", "otherBranch", "damaged"] as const
export type OverrideReason = (typeof OVERRIDE_REASONS)[number]

/** Add product › Category: Medicines › sub (as drawn: "Medicines › Stomach"). */
export const ADD_CATEGORIES: { key: string; category: Product["category"]; sub?: Bi }[] = [
  { key: "stomach", category: "medicines", sub: { en: "Stomach", ar: "المعدة" } },
  { key: "heart", category: "medicines", sub: { en: "Heart", ar: "القلب" } },
  { key: "pain", category: "medicines", sub: { en: "Pain relief", ar: "مسكنات" } },
  { key: "antibiotics", category: "medicines", sub: { en: "Antibiotics", ar: "مضادات حيوية" } },
  { key: "respiratory", category: "medicines", sub: { en: "Respiratory", ar: "الجهاز التنفسي" } },
  { key: "diabetes", category: "diabetes" },
  { key: "vitamins", category: "vitamins" },
  { key: "skin", category: "skin" },
]
