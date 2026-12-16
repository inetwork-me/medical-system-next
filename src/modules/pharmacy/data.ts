import type { Bi } from "@/lib/mock/bi"
import { SELL_TODAY, type BranchId, type Product } from "@/modules/stock/data"

/*
 * Pharmacy (design v16.0, Figma file 6 · page "Pharmacy"). Products and batches are the Stock store's (one catalogue, one
 * set of batches, with each batch's supplier, cost, price and received date in `modules/stock/data.ts`); this file only
 * adds what Pharmacy keeps on top, merged at read time in ./store.ts:
 *  - the supplier invoice per batch and the design's suggested action,
 *  - the sale-line history (every line keeps its batch, its batch cost and the real price), write-offs,
 *  - the catalogue-wide design figures (412 products, 96 batches, P&L last 30 days …) that the session's changes move.
 * Demo clock: Tue 8 Dec 2026 (27 Jumada II 1448), the counter at Olaya; the viewer is Reem Alharbi, pharmacist.
 */

/*
 * Why not Stock's 25 Nov: the Pharmacy designs count from Tue 8 Dec ("82 days", "in 23 days", the 30-day P&L window,
 * receipt S-2612-…), and the Stock designs count from 25 Nov; one shared clock would break one set of figures. The 8 Dec
 * clock is Stock's `SELL_TODAY`: every module that takes packs off the shelf refuses a batch expired by it, so the two that
 * expire in between (Ventolin V-1022 and Glucophage G-29110, 30 Nov, drawn as "expired 30/11/2026") are never sold anywhere;
 * Stock's own screens still count them as "in 30 days".
 */
export const PHARMACY_TODAY = SELL_TODAY
export const PHARMACY_BRANCH: BranchId = "olaya"
/** Batches that expire within this many days get the amber "Expires soon" chip and join the "Sell soon" list. */
export const SELL_SOON_DAYS = 90
/** P&L, Products "· 30 days" and the Suppliers margin look back this many days. */
export const WINDOW_DAYS = 30

/* ------------------------------------------------------------------ products */

/** The order the Products list and the counter search show first (as drawn); the rest of the catalogue follows. */
export const DESIGN_ORDER = ["amlodipine-5", "augmentin-1g", "panadol-extra-24", "ventolin-100", "lantus-solostar", "glucophage-500", "vitamin-d3-50000", "amlodipine-10"]

/** Product page facts Stock doesn't keep: the most packs one prescription may take. */
export const MAX_PER_RX: Record<string, number> = { "amlodipine-5": 3, "amlodipine-10": 3, "augmentin-1g": 1, "ventolin-100": 2, "lantus-solostar": 5, "glucophage-500": 3 }

/* ------------------------------------------------------------------ batches */

/**
 * What only Pharmacy keeps per batch number (product + batch no.): the supplier invoice it came on and the design's
 * suggested action on the Batches list. The batch itself (supplier, cost, price, received date / qty, closed) is Stock's
 * record (`modules/stock/data.ts` BATCHES): one set of batches, nothing copied.
 */
export type BatchExtra = {
  /** Supplier invoice the batch came on ("INV MS-20931"). */
  invoice?: string
  /** Design's suggested action on the Batches list (Return to supplier · Discount · Transfer); else it's worked out. */
  action?: "return" | "discount" | "transfer"
}
export const factKey = (productId: string, batchNo: string) => `${productId}:${batchNo}`

export const BATCH_EXTRA: Record<string, BatchExtra> = {
  [factKey("amlodipine-5", "B-23655")]: { invoice: "MS-20931" },
  [factKey("amlodipine-5", "B-24117")]: { invoice: "GPD-77104" },
  [factKey("amlodipine-5", "B-24390")]: { invoice: "GPD-77588" },
  [factKey("amlodipine-5", "B-22980")]: { invoice: "RSP-5521" },
  [factKey("amlodipine-10", "B-24480")]: { invoice: "GPD-77390" },
  [factKey("amlodipine-10", "B-24610")]: { invoice: "GPD-77862" },
  [factKey("augmentin-1g", "A-1903")]: { invoice: "NMT-4410" },
  [factKey("augmentin-1g", "B-24502")]: { invoice: "NMT-4467" },
  [factKey("panadol-extra-24", "P-87005")]: { invoice: "GPD-74120" },
  [factKey("panadol-extra-24", "P-88120")]: { invoice: "GPD-77260" },
  [factKey("panadol-extra-24", "P-88410")]: { invoice: "MS-21480" },
  [factKey("panadol-extra-24", "P-88902")]: { invoice: "GPD-77940" },
  [factKey("ventolin-100", "V-1187")]: { invoice: "RSP-5790", action: "return" },
  [factKey("ventolin-100", "V-1022")]: { invoice: "RSP-5610" },
  [factKey("lantus-solostar", "L-54870")]: { invoice: "MS-21102", action: "transfer" },
  [factKey("lantus-solostar", "L-55021")]: { invoice: "MS-21516" },
  [factKey("lantus-solostar", "L-55190")]: { invoice: "MS-21877" },
  [factKey("glucophage-500", "G-29110")]: { invoice: "NMT-3982" },
  [factKey("glucophage-500", "G-30914")]: { invoice: "NMT-4459" },
  [factKey("vitamin-d3-50000", "D-7712")]: { invoice: "RSP-5822", action: "discount" },
}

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
  // The two batches that expired on 30 Nov sold the rest of their packs before the 30-day window (received − left), so
  // P&L · last 30 days shows them as write-off only, as drawn (V-1022 −71.60, G-29110 −340.40).
  S("S-2606-0233", "ventolin-100", "V-1022", 14, 22.4, 17.9, "2026-06-10T11:20"),
  S("S-2609-0047", "ventolin-100", "V-1022", 12, 22.4, 17.9, "2026-09-02T16:40"),
  S("S-2603-0318", "glucophage-500", "G-29110", 40, 13.25, 8.51, "2026-03-15T10:05"),
  S("S-2607-0201", "glucophage-500", "G-29110", 40, 13.25, 8.51, "2026-07-20T12:30"),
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
/** By supplier · last 30 days (design): profit, batches, margin; Red Sea also wrote off SAR 1,130. Revenues sum to the KPI (79,240). */
export const PNL_SUPPLIERS: { supplierId: string; profit: number; batches: number; revenue: number; writeOffs: number }[] = [
  { supplierId: "gulf", profit: 9420.6, batches: 14, revenue: 28012, writeOffs: 420 },
  { supplierId: "medico", profit: 7880.1, batches: 11, revenue: 25165, writeOffs: 380 },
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
