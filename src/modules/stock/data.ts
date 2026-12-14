import type { Bi } from "@/lib/mock/bi"

/*
 * Stock (design v11.0) — sample records as drawn in FigCraft (page "Stock"). The listed rows are the design's; the
 * catalogue-wide figures (2,418 products, 6,912 batches, stock value per branch …) are design constants that the session's
 * changes move (see rules.ts → withDelta). Demo clock: Wed 25 Nov 2026; the viewer is Dr. Khaled Mansour (admin), at Olaya.
 */

export const STOCK_TODAY = "2026-11-25"
/**
 * v16.0: the selling clock. Stock's screens count from 25 Nov (its designs), the Pharmacy designs from Tue 8 Dec, and both sell
 * from the same batches. Anything that takes packs off the shelf (Sales counter, Sales › Pharmacy, the Pharmacy counter, home
 * visits) refuses a batch that has expired by the later of the two clocks, so Ventolin V-1022 and Glucophage G-29110 (expired
 * 30 Nov) can never be sold anywhere, even while Stock still counts them as "in 30 days".
 */
export const SELL_TODAY = "2026-12-08"
/** The viewer's working branch: Adjust stock and the product page's "System" figure use it. */
export const HOME_BRANCH: BranchId = "olaya"

export type BranchId = "olaya" | "malaz" | "jeddah"
export const BRANCHES: BranchId[] = ["olaya", "malaz", "jeddah"]
export const BRANCH_NAME: Record<BranchId, Bi> = {
  olaya: { en: "Olaya", ar: "العليا" },
  malaz: { en: "Malaz", ar: "الملز" },
  jeddah: { en: "Jeddah", ar: "جدة" },
}

/* ------------------------------------------------------------------ products */

export type Category = "medicines" | "diabetes" | "optical" | "skin" | "supplies" | "vitamins"
export const CATEGORIES: Category[] = ["medicines", "diabetes", "vitamins", "optical", "skin", "supplies"]

export type Reorder = { point: number; qty: number }
export type ProductSupplier = { supplierId: string; cost: number; leadDays: number; main?: boolean }

export type Product = {
  id: string
  sku: string
  gtin?: string
  sfdaCode?: string
  /** List name ("Amlodipine 5 mg · 30 tabs"). */
  name: Bi
  /** Product page title ("Amlodipine 5 mg · 30 tablets"); defaults to `name`. */
  fullName?: Bi
  /** Header / menu title ("Amlodipine 5 mg"). */
  short: Bi
  /** Badge word ("Insulin · Jeddah" on the Out of stock KPI); defaults to `short`. */
  tag?: Bi
  /** Plural used in sentences ("Insulin pens out at Jeddah"). */
  plural?: Bi
  category: Category
  sub?: Bi
  rxOnly: boolean
  controlled: boolean
  coldChain: boolean
  /** 0 (medicines) or 15. */
  vatRate: 0 | 15
  prices: { counter: number; online: number; business: number; cost: number }
  sfdaMaxPrice?: number
  reorder: Record<BranchId, Reorder>
  suppliers: ProductSupplier[]
  /** Units sold in the last 30 days, all branches. */
  sold30: number
}

const R = (o: [number, number], m: [number, number], j: [number, number]): Record<BranchId, Reorder> => ({
  olaya: { point: o[0], qty: o[1] },
  malaz: { point: m[0], qty: m[1] },
  jeddah: { point: j[0], qty: j[1] },
})

export const PRODUCTS: Product[] = [
  {
    id: "amlodipine-5",
    sku: "100231",
    gtin: "6281234500231",
    sfdaCode: "1405222",
    name: { en: "Amlodipine 5 mg · 30 tabs", ar: "أملوديبين 5 ملغ · 30 حبة" },
    fullName: { en: "Amlodipine 5 mg · 30 tablets", ar: "أملوديبين 5 ملغ · 30 حبة" },
    short: { en: "Amlodipine 5 mg", ar: "أملوديبين 5 ملغ" },
    category: "medicines",
    sub: { en: "Heart", ar: "القلب" },
    rxOnly: true,
    controlled: false,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 18.5, online: 18.5, business: 16, cost: 11.2 },
    sfdaMaxPrice: 21,
    reorder: R([40, 120], [30, 90], [30, 90]),
    suppliers: [
      { supplierId: "gulf", cost: 11.2, leadDays: 2, main: true },
      { supplierId: "medico", cost: 11.6, leadDays: 4 },
    ],
    sold30: 1284,
  },
  {
    id: "glucose-strips-50",
    sku: "300118",
    gtin: "6281234300118",
    name: { en: "Glucose strips · 50", ar: "شرائط السكر · 50" },
    short: { en: "Glucose strips", ar: "شرائط السكر" },
    category: "diabetes",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 79, online: 75, business: 68, cost: 52 },
    reorder: R([20, 60], [30, 60], [20, 40]),
    suppliers: [{ supplierId: "medico", cost: 52, leadDays: 4, main: true }],
    sold30: 236,
  },
  {
    id: "insulin-glargine-5",
    sku: "100877",
    gtin: "6281234100877",
    sfdaCode: "1302871",
    name: { en: "Insulin glargine pen · 5", ar: "قلم إنسولين جلارجين · 5" },
    short: { en: "Insulin glargine pen", ar: "قلم إنسولين جلارجين" },
    plural: { en: "Insulin pens", ar: "أقلام الإنسولين" },
    tag: { en: "Insulin", ar: "الإنسولين" },
    category: "medicines",
    sub: { en: "Diabetes", ar: "السكري" },
    rxOnly: true,
    controlled: false,
    coldChain: true,
    vatRate: 0,
    prices: { counter: 168, online: 168, business: 155, cost: 121 },
    sfdaMaxPrice: 186,
    reorder: R([10, 30], [10, 30], [10, 30]),
    suppliers: [{ supplierId: "gulf", cost: 121, leadDays: 2, main: true }],
    sold30: 92,
  },
  {
    id: "tramadol-50",
    sku: "100940",
    gtin: "6281234100940",
    sfdaCode: "1108843",
    name: { en: "Tramadol 50 mg · 20 caps", ar: "ترامادول 50 ملغ · 20 كبسولة" },
    short: { en: "Tramadol 50 mg", ar: "ترامادول 50 ملغ" },
    category: "medicines",
    sub: { en: "Pain", ar: "الألم" },
    rxOnly: true,
    controlled: true,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 22, online: 22, business: 20, cost: 13 },
    sfdaMaxPrice: 24.5,
    reorder: R([15, 40], [15, 40], [10, 30]),
    suppliers: [{ supplierId: "gulf", cost: 13, leadDays: 2, main: true }],
    sold30: 61,
  },
  {
    id: "lenses-monthly-6",
    sku: "500210",
    gtin: "6281234500210",
    name: { en: "Monthly contact lenses · 6", ar: "عدسات شهرية · 6" },
    short: { en: "Monthly contact lenses", ar: "عدسات شهرية" },
    category: "optical",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 120, online: 115, business: 104, cost: 72 },
    reorder: R([10, 30], [10, 20], [10, 20]),
    suppliers: [{ supplierId: "vision", cost: 72, leadDays: 5, main: true }],
    sold30: 48,
  },
  {
    id: "sunscreen-spf50",
    sku: "700045",
    gtin: "6281234700045",
    name: { en: "Sunscreen SPF 50 · 50 ml", ar: "واقي شمس SPF 50 · 50 مل" },
    short: { en: "Sunscreen SPF 50", ar: "واقي شمس SPF 50" },
    category: "skin",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 89, online: 85, business: 76, cost: 55 },
    reorder: R([10, 30], [15, 30], [10, 20]),
    suppliers: [{ supplierId: "derma", cost: 55, leadDays: 3, main: true }],
    sold30: 57,
  },
  {
    id: "nitrile-gloves-100",
    sku: "800012",
    gtin: "6281234800012",
    name: { en: "Nitrile gloves · 100", ar: "قفازات نتريل · 100" },
    short: { en: "Nitrile gloves", ar: "قفازات نتريل" },
    category: "supplies",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 24, online: 24, business: 20, cost: 9.5 },
    reorder: R([100, 300], [80, 200], [60, 200]),
    suppliers: [{ supplierId: "medico", cost: 9.5, leadDays: 4, main: true }],
    sold30: 410,
  },
  // Rows the list loads with Show more, and the products the other screens name.
  {
    id: "vitamin-c-1000",
    sku: "600311",
    gtin: "6281234600311",
    name: { en: "Vitamin C 1000 mg · 20", ar: "فيتامين سي 1000 ملغ · 20" },
    short: { en: "Vitamin C 1000 mg", ar: "فيتامين سي 1000 ملغ" },
    category: "vitamins",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 32, online: 30, business: 27, cost: 18 },
    reorder: R([20, 60], [20, 60], [15, 40]),
    suppliers: [{ supplierId: "gulf", cost: 18, leadDays: 2, main: true }],
    sold30: 118,
  },
  {
    id: "saline-nasal",
    sku: "100512",
    gtin: "6281234100512",
    sfdaCode: "1204417",
    name: { en: "Saline nasal spray", ar: "بخاخ أنف ملحي" },
    short: { en: "Saline nasal spray", ar: "بخاخ أنف ملحي" },
    category: "medicines",
    sub: { en: "Cold and flu", ar: "الزكام" },
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 14, online: 14, business: 12, cost: 9 },
    sfdaMaxPrice: 16,
    reorder: R([10, 30], [10, 30], [10, 30]),
    suppliers: [{ supplierId: "gulf", cost: 9, leadDays: 2, main: true }],
    sold30: 74,
  },
  {
    id: "omega-3-60",
    sku: "600402",
    gtin: "6281234600402",
    name: { en: "Omega-3 · 60 caps", ar: "أوميغا 3 · 60 كبسولة" },
    short: { en: "Omega-3", ar: "أوميغا 3" },
    category: "vitamins",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 65, online: 62, business: 55, cost: 40 },
    reorder: R([10, 30], [10, 30], [10, 20]),
    suppliers: [{ supplierId: "derma", cost: 40, leadDays: 3, main: true }],
    sold30: 39,
  },
  {
    id: "vitamin-d3",
    sku: "600120",
    gtin: "6281234600120",
    name: { en: "Vitamin D3 · 5000 IU · 30", ar: "فيتامين د · 5000 وحدة · 30" },
    short: { en: "Vitamin D3", ar: "فيتامين د" },
    category: "vitamins",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 15,
    prices: { counter: 45, online: 42, business: 38, cost: 24 },
    reorder: R([20, 60], [20, 60], [15, 40]),
    suppliers: [{ supplierId: "gulf", cost: 24, leadDays: 2, main: true }],
    sold30: 142,
  },
  {
    id: "lancets-100",
    sku: "300120",
    gtin: "6281234300120",
    name: { en: "Lancets · 100", ar: "إبر وخز · 100" },
    short: { en: "Lancets", ar: "إبر وخز" },
    category: "diabetes",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 29, online: 27, business: 24, cost: 18 },
    reorder: R([20, 40], [20, 40], [15, 30]),
    suppliers: [{ supplierId: "medico", cost: 18, leadDays: 4, main: true }],
    sold30: 96,
  },
  {
    id: "pen-needles-100",
    sku: "300125",
    gtin: "6281234300125",
    name: { en: "Insulin pen needles · 100", ar: "إبر قلم الإنسولين · 100" },
    short: { en: "Insulin pen needles", ar: "إبر قلم الإنسولين" },
    category: "diabetes",
    rxOnly: false,
    controlled: false,
    coldChain: false,
    vatRate: 0,
    prices: { counter: 75, online: 72, business: 64, cost: 49 },
    reorder: R([10, 30], [10, 30], [10, 20]),
    suppliers: [{ supplierId: "medico", cost: 49, leadDays: 4, main: true }],
    sold30: 54,
  },
  // Sold at the counter and dispensed in Pharmacy (Sales v11.0).
  P("paracetamol-500", "100105", "1101052", ["Paracetamol 500 mg · 24", "باراسيتامول 500 ملغ · 24"], ["Paracetamol 500 mg", "باراسيتامول 500 ملغ"], "medicines", { counter: 6, online: 6, business: 5, cost: 3.2 }, { sub: { en: "Pain", ar: "الألم" }, sfdaMaxPrice: 7, sold30: 640, reorder: R([30, 120], [30, 120], [30, 120]) }),
  P("vitamin-d3-50000", "200412", "1203304", ["Vitamin D3 50,000 IU · 4", "فيتامين د 50,000 · 4"], ["Vitamin D3 50,000 IU", "فيتامين د 50,000 وحدة"], "vitamins", { counter: 39, online: 37, business: 33, cost: 21 }, { sfdaMaxPrice: 44, sold30: 962, reorder: R([40, 120], [30, 90], [20, 60]) }),
  P("bandage-roll-10", "400210", undefined, ["Bandage roll · 10 cm", "رباط ضاغط · 10 سم"], ["Bandage roll", "رباط ضاغط"], "supplies", { counter: 8.5, online: 8.5, business: 7, cost: 3.6 }, { vatRate: 15, supplier: "medico", sold30: 180, reorder: R([60, 200], [40, 120], [40, 120]) }),
  P("aspocid-81", "100318", "1406118", ["Aspocid 81 mg · 30 tabs", "أسبوسيد 81 ملغ · 30 حبة"], ["Aspocid 81 mg", "أسبوسيد 81 ملغ"], "medicines", { counter: 9.5, online: 9.5, business: 8.5, cost: 6.1 }, { rx: true, full: ["Aspocid 81 mg tablets", "أسبوسيد 81 ملغ حبوب"], sub: { en: "Heart", ar: "القلب" }, sfdaMaxPrice: 10.5, sold30: 310 }),
  P("aspirin-81", "100319", "1406119", ["Aspirin 81 mg · 30 tabs", "أسبرين 81 ملغ · 30 حبة"], ["Aspirin 81 mg", "أسبرين 81 ملغ"], "medicines", { counter: 6.2, online: 6.2, business: 5.5, cost: 3.4 }, { rx: true, full: ["Aspirin 81 mg tablets", "أسبرين 81 ملغ حبوب"], sub: { en: "Heart", ar: "القلب" }, sfdaMaxPrice: 7, sold30: 240 }),
  P("atorvastatin-20", "100402", "1407402", ["Atorvastatin 20 mg · 30 tabs", "أتورفاستاتين 20 ملغ · 30 حبة"], ["Atorvastatin 20 mg", "أتورفاستاتين 20 ملغ"], "medicines", { counter: 46.25, online: 46.25, business: 41, cost: 29 }, { rx: true, full: ["Atorvastatin 20 mg tablets", "أتورفاستاتين 20 ملغ حبوب"], sub: { en: "Heart", ar: "القلب" }, sfdaMaxPrice: 52, sold30: 280 }),
  // Given at home visits (Appointments v13.0): the home nurse takes 1 unit per shot from the batch she picks.
  { ...P("vaxigrip-tetra", "100961", "1109961", ["Vaxigrip Tetra · flu vaccine · 0.5 mL", "فاكسيغريب تترا · لقاح الإنفلونزا · 0.5 مل"], ["Vaxigrip Tetra", "فاكسيغريب تترا"], "medicines", { counter: 55, online: 55, business: 48, cost: 32 }, { rx: true, sub: { en: "Vaccines", ar: "اللقاحات" }, sfdaMaxPrice: 60, sold30: 46, reorder: R([20, 60], [10, 30], [10, 30]) }), coldChain: true },
  P("pregabalin-75", "100955", "1108955", ["Pregabalin 75 mg · 28 caps", "بريجابالين 75 ملغ · 28 كبسولة"], ["Pregabalin 75 mg", "بريجابالين 75 ملغ"], "medicines", { counter: 64, online: 64, business: 58, cost: 41 }, { rx: true, controlled: true, sub: { en: "Pain", ar: "الألم" }, sfdaMaxPrice: 70, sold30: 38, reorder: R([10, 30], [10, 30], [10, 30]) }),
  // v16.0 Pharmacy: the medicines the Pharmacy designs sell (one catalogue: Stock, Sales and Pharmacy all list them).
  ...pharmacyProducts(),
]

/** A plain catalogue product (Sales additions): GTIN = 628123 + SKU, Gulf Pharma as the main supplier. */
function P(
  id: string,
  sku: string,
  sfdaCode: string | undefined,
  name: [string, string],
  short: [string, string],
  category: Category,
  prices: Product["prices"],
  o: { rx?: boolean; controlled?: boolean; full?: [string, string]; sub?: Bi; vatRate?: 0 | 15; sfdaMaxPrice?: number; sold30: number; reorder?: Record<BranchId, Reorder>; supplier?: string }
): Product {
  return {
    id,
    sku,
    gtin: `6281234${sku}`,
    sfdaCode,
    name: { en: name[0], ar: name[1] },
    fullName: o.full && { en: o.full[0], ar: o.full[1] },
    short: { en: short[0], ar: short[1] },
    category,
    sub: o.sub,
    rxOnly: !!o.rx,
    controlled: !!o.controlled,
    coldChain: false,
    vatRate: o.vatRate ?? 0,
    prices,
    sfdaMaxPrice: o.sfdaMaxPrice,
    reorder: o.reorder ?? R([20, 60], [20, 60], [20, 60]),
    suppliers: [{ supplierId: o.supplier ?? "gulf", cost: prices.cost, leadDays: o.supplier === "medico" ? 4 : 2, main: true }],
    sold30: o.sold30,
  }
}

/** v16.0 Pharmacy: medicines the Pharmacy designs show (Augmentin, Panadol Extra …). Same reorder point at every branch. */
function pharmacyProducts(): Product[] {
  const X = (
    id: string,
    sku: string,
    name: [string, string],
    short: [string, string],
    o: { sub: Bi; category?: Category; rx: boolean; vat?: 0 | 15; price: number; cost: number; supplier: string; lead: number; cold?: boolean; max?: number; sold30: number; reorder: [number, number] }
  ): Product => ({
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
    reorder: R(o.reorder, o.reorder, o.reorder),
    suppliers: [{ supplierId: o.supplier, cost: o.cost, leadDays: o.lead, main: true }],
    sold30: o.sold30,
  })
  return [
    X("augmentin-1g", "100877", ["Augmentin 1 g · 14 tablets", "أوجمنتين 1 جم · 14 حبة"], ["Augmentin 1 g", "أوجمنتين 1 جم"], { sub: { en: "Antibiotics", ar: "مضادات حيوية" }, rx: true, price: 46.75, cost: 31.4, supplier: "najd", lead: 3, max: 52, sold30: 60, reorder: [20, 60] }),
    X("panadol-extra-24", "100412", ["Panadol Extra · 24 tablets", "بنادول إكسترا · 24 حبة"], ["Panadol Extra", "بنادول إكسترا"], { sub: { en: "Pain relief", ar: "مسكنات" }, rx: false, vat: 15, price: 9.5, cost: 5.6, supplier: "gulf", lead: 2, sold30: 96, reorder: [60, 200] }),
    X("ventolin-100", "100733", ["Ventolin inhaler 100 mcg", "بخاخ فنتولين 100 مكغ"], ["Ventolin inhaler", "بخاخ فنتولين"], { sub: { en: "Respiratory", ar: "الجهاز التنفسي" }, rx: true, price: 24.1, cost: 17.9, supplier: "redsea", lead: 5, max: 27, sold30: 14, reorder: [10, 30] }),
    X("lantus-solostar", "100881", ["Lantus SoloStar pen 100 IU/ml", "قلم لانتوس سولوستار 100 وحدة/مل"], ["Lantus SoloStar", "لانتوس سولوستار"], { sub: { en: "Diabetes", ar: "السكري" }, category: "diabetes", rx: true, price: 54, cost: 39.8, supplier: "medico", lead: 4, cold: true, max: 61, sold30: 22, reorder: [10, 30] }),
    X("glucophage-500", "100544", ["Glucophage 500 mg · 50 tablets", "جلوكوفاج 500 ملغ · 50 حبة"], ["Glucophage 500 mg", "جلوكوفاج 500 ملغ"], { sub: { en: "Diabetes", ar: "السكري" }, category: "diabetes", rx: true, price: 13.25, cost: 8.2, supplier: "najd", lead: 3, max: 15, sold30: 60, reorder: [40, 120] }),
    X("amlodipine-10", "100248", ["Amlodipine 10 mg · 30 tablets", "أملوديبين 10 ملغ · 30 حبة"], ["Amlodipine 10 mg", "أملوديبين 10 ملغ"], { sub: { en: "Heart", ar: "القلب" }, rx: true, price: 24, cost: 15.2, supplier: "gulf", lead: 2, max: 32.5, sold30: 40, reorder: [20, 60] }),
  ]
}

/** Rows shown before Show more (the design's 7). */
export const FIRST_PAGE = 7

/* ------------------------------------------------------------------ batches */

export type Batch = {
  id: string
  productId: string
  branch: BranchId
  batchNo: string
  expiry: string
  qty: number
  /*
   * v16.0 (Pharmacy): optional per-batch money and receiving facts. Stock works without them; Pharmacy, Sales › Pharmacy
   * and the P&L read them when present. Cost and price are per batch, not per product.
   */
  /** Who delivered this batch (SUPPLIERS id). */
  supplierId?: string
  /** What we paid per pack for this batch (SAR). */
  unitCost?: number
  /** Default selling price per pack for this batch (SAR); a sale line keeps the real price it sold at. */
  sellPrice?: number
  /** When the batch was received (ISO); ties in FEFO sell FIFO by this. */
  receivedAt?: string
  /** Packs received, for "left of received" (120/300). */
  receivedQty?: number
  /** Sold out or written off: kept for P&L history, never sold from. */
  closed?: boolean
}

const B = (productId: string, branch: BranchId, batchNo: string, expiry: string, qty: number): Batch => ({
  id: `${batchNo}@${branch}`,
  productId,
  branch,
  batchNo,
  expiry,
  qty,
})

const STOCK_BATCHES: Batch[] = [
  // Amlodipine — as drawn on its product page (344 in all).
  B("amlodipine-5", "olaya", "B-24117", "2027-08-31", 46),
  B("amlodipine-5", "olaya", "B-23655", "2027-02-28", 120),
  B("amlodipine-5", "malaz", "B-24117", "2027-08-31", 90),
  B("amlodipine-5", "jeddah", "B-24390", "2027-11-30", 88),
  B("glucose-strips-50", "olaya", "B-23980", "2027-06-30", 9),
  B("glucose-strips-50", "malaz", "B-23980", "2027-06-30", 64),
  B("glucose-strips-50", "jeddah", "B-24012", "2027-07-31", 30),
  B("insulin-glargine-5", "olaya", "B-24288", "2027-04-30", 14),
  B("insulin-glargine-5", "malaz", "B-24288", "2027-04-30", 22),
  B("tramadol-50", "olaya", "B-23710", "2027-09-30", 40),
  B("tramadol-50", "malaz", "B-23710", "2027-09-30", 35),
  B("tramadol-50", "jeddah", "B-23744", "2027-10-31", 20),
  B("lenses-monthly-6", "olaya", "L-5521", "2028-03-31", 31),
  B("lenses-monthly-6", "malaz", "L-5521", "2028-03-31", 12),
  B("lenses-monthly-6", "jeddah", "L-5530", "2028-05-31", 18),
  B("sunscreen-spf50", "olaya", "B-23402", "2027-12-31", 22),
  B("sunscreen-spf50", "malaz", "B-23402", "2027-12-31", 40),
  B("sunscreen-spf50", "jeddah", "B-23415", "2028-01-31", 15),
  B("nitrile-gloves-100", "olaya", "B-24466", "2029-06-30", 300),
  B("nitrile-gloves-100", "malaz", "B-24310", "2029-02-28", 180),
  B("nitrile-gloves-100", "jeddah", "B-24310", "2029-02-28", 120),
  // Batches and expiry (as drawn).
  B("vitamin-c-1000", "olaya", "B-22810", "2026-12-15", 34),
  B("vitamin-c-1000", "malaz", "B-23820", "2027-08-31", 50),
  B("vitamin-c-1000", "jeddah", "B-23820", "2027-08-31", 26),
  B("saline-nasal", "jeddah", "B-22104", "2026-11-20", 6),
  B("saline-nasal", "olaya", "B-23560", "2027-09-30", 25),
  B("saline-nasal", "malaz", "B-23560", "2027-09-30", 18),
  B("omega-3-60", "olaya", "B-23011", "2027-01-20", 18),
  B("omega-3-60", "malaz", "B-23940", "2027-10-31", 24),
  B("omega-3-60", "jeddah", "B-23940", "2027-10-31", 12),
  B("vitamin-d3", "olaya", "B-24020", "2027-12-31", 70),
  B("vitamin-d3", "malaz", "B-24020", "2027-12-31", 85),
  B("vitamin-d3", "jeddah", "B-24055", "2028-01-31", 40),
  B("lancets-100", "olaya", "B-24120", "2029-01-31", 48),
  B("lancets-100", "malaz", "B-24120", "2029-01-31", 36),
  B("lancets-100", "jeddah", "B-24120", "2029-01-31", 30),
  B("pen-needles-100", "olaya", "B-24200", "2028-08-31", 26),
  B("pen-needles-100", "malaz", "B-24200", "2028-08-31", 6),
  B("pen-needles-100", "jeddah", "B-24200", "2028-08-31", 14),
  // Counter and Pharmacy (Sales v11.0): Olaya stock as the counter grid shows it.
  B("omega-3-60", "olaya", "B-23940", "2027-10-31", 22),
  B("paracetamol-500", "olaya", "B-24150", "2028-04-30", 84),
  B("paracetamol-500", "malaz", "B-24150", "2028-04-30", 96),
  B("paracetamol-500", "jeddah", "B-24162", "2028-05-31", 70),
  B("vitamin-d3-50000", "olaya", "B-24071", "2028-02-29", 120),
  B("vitamin-d3-50000", "malaz", "B-24071", "2028-02-29", 64),
  B("vitamin-d3-50000", "jeddah", "B-24088", "2028-03-31", 40),
  B("bandage-roll-10", "olaya", "B-24300", "2030-01-31", 210),
  B("bandage-roll-10", "malaz", "B-24300", "2030-01-31", 150),
  B("bandage-roll-10", "jeddah", "B-24300", "2030-01-31", 130),
  B("aspocid-81", "olaya", "B-23975", "2027-05-31", 40),
  B("aspocid-81", "malaz", "B-23975", "2027-05-31", 36),
  B("aspirin-81", "olaya", "B-23980", "2027-03-31", 60),
  B("aspirin-81", "malaz", "B-23980", "2027-03-31", 45),
  B("aspirin-81", "jeddah", "B-24010", "2027-06-30", 30),
  B("atorvastatin-20", "olaya", "B-24302", "2028-01-31", 38),
  B("atorvastatin-20", "malaz", "B-24302", "2028-01-31", 30),
  B("atorvastatin-20", "jeddah", "B-24310", "2028-02-29", 24),
  B("pregabalin-75", "olaya", "B-23890", "2027-07-31", 28),
  B("pregabalin-75", "malaz", "B-23890", "2027-07-31", 20),
  B("vaxigrip-tetra", "olaya", "V2611-04", "2027-06-30", 36),
  B("vaxigrip-tetra", "olaya", "V2612-02", "2027-09-30", 12),
  B("vaxigrip-tetra", "malaz", "V2611-04", "2027-06-30", 20),
]

/* ------------------------------------------------------------------ v16.0 Pharmacy: batch money and receiving facts */

/** Per batch number (product + batch no.): supplier, cost, price, received date / qty. Applied to every branch row of it. */
const BATCH_FACTS: Record<string, Partial<Batch>> = {
  "amlodipine-5:B-23655": { supplierId: "medico", unitCost: 11.6, sellPrice: 18.5, receivedAt: "2026-02-14", receivedQty: 300 },
  "amlodipine-5:B-24117": { supplierId: "gulf", unitCost: 11.2, sellPrice: 18.5, receivedAt: "2026-08-03", receivedQty: 240 },
  "amlodipine-5:B-24390": { supplierId: "gulf", unitCost: 10.9, sellPrice: 18.5, receivedAt: "2026-10-30", receivedQty: 100 },
}

/** Batches of the Pharmacy designs (home branch Olaya unless noted), with their supplier, cost and price. */
const PB = (productId: string, batchNo: string, expiry: string, qty: number, f: Partial<Batch> & { branch?: BranchId }): Batch => {
  const { branch = "olaya", ...facts } = f
  return { id: `${batchNo}@${branch}`, productId, branch, batchNo, expiry, qty, ...facts }
}
const PHARMACY_BATCHES: Batch[] = [
  // Amlodipine 5 mg · the closed Red Sea batch (150 sold, 50 written off when it expired).
  PB("amlodipine-5", "B-22980", "2026-10-31", 0, { branch: "malaz", supplierId: "redsea", unitCost: 12, sellPrice: 17, receivedAt: "2025-11-02", receivedQty: 200, closed: true }),
  PB("amlodipine-10", "B-24480", "2027-07-31", 60, { supplierId: "gulf", unitCost: 15.2, sellPrice: 24, receivedAt: "2026-09-14", receivedQty: 100 }),
  PB("amlodipine-10", "B-24610", "2028-01-31", 36, { supplierId: "gulf", unitCost: 15.4, sellPrice: 24, receivedAt: "2026-11-20", receivedQty: 36 }),
  PB("augmentin-1g", "A-1903", "2027-01-10", 22, { supplierId: "najd", unitCost: 31.4, sellPrice: 46.75, receivedAt: "2026-10-23", receivedQty: 52 }),
  PB("augmentin-1g", "B-24502", "2027-09-30", 42, { supplierId: "najd", unitCost: 31.1, sellPrice: 46.75, receivedAt: "2026-11-12", receivedQty: 72 }),
  PB("panadol-extra-24", "P-87005", "2027-03-05", 40, { supplierId: "gulf", unitCost: 5.4, sellPrice: 9.5, receivedAt: "2026-01-03", receivedQty: 96 }),
  PB("panadol-extra-24", "P-88120", "2027-09-30", 80, { supplierId: "gulf", unitCost: 5.6, sellPrice: 9.5, receivedAt: "2026-09-02", receivedQty: 120 }),
  PB("panadol-extra-24", "P-88410", "2027-12-31", 60, { supplierId: "medico", unitCost: 5.7, sellPrice: 9.5, receivedAt: "2026-10-18", receivedQty: 60 }),
  PB("panadol-extra-24", "P-88902", "2028-03-31", 30, { supplierId: "gulf", unitCost: 5.8, sellPrice: 9.5, receivedAt: "2026-11-29", receivedQty: 30 }),
  PB("ventolin-100", "V-1187", "2026-12-31", 6, { supplierId: "redsea", unitCost: 17.9, sellPrice: 24.1, receivedAt: "2026-08-24", receivedQty: 20 }),
  PB("ventolin-100", "V-1022", "2026-11-30", 4, { supplierId: "redsea", unitCost: 17.9, sellPrice: 24.1, receivedAt: "2026-05-12", receivedQty: 30 }),
  PB("lantus-solostar", "L-54870", "2027-03-06", 8, { supplierId: "medico", unitCost: 39.8, sellPrice: 54, receivedAt: "2026-09-22", receivedQty: 20 }),
  PB("lantus-solostar", "L-55021", "2027-04-30", 20, { supplierId: "medico", unitCost: 39.8, sellPrice: 54, receivedAt: "2026-10-26", receivedQty: 30 }),
  PB("lantus-solostar", "L-55190", "2027-08-31", 14, { supplierId: "medico", unitCost: 40.2, sellPrice: 54, receivedAt: "2026-11-24", receivedQty: 14 }),
  PB("glucophage-500", "G-29110", "2026-11-30", 40, { supplierId: "najd", unitCost: 8.51, sellPrice: 13.25, receivedAt: "2025-12-10", receivedQty: 120 }),
  PB("glucophage-500", "G-30914", "2027-12-31", 150, { supplierId: "najd", unitCost: 8.2, sellPrice: 13.25, receivedAt: "2026-11-06", receivedQty: 210 }),
  PB("vitamin-d3-50000", "D-7712", "2027-02-15", 6, { supplierId: "redsea", unitCost: 14, sellPrice: 28, receivedAt: "2026-09-11", receivedQty: 20 }),
]

/** Every batch: Stock's (with the v16 facts where the designs give them) and the Pharmacy designs' batches. */
export const BATCHES: Batch[] = [...STOCK_BATCHES.map((b) => ({ ...b, ...BATCH_FACTS[`${b.productId}:${b.batchNo}`] })), ...PHARMACY_BATCHES]

/* ------------------------------------------------------------------ catalogue-wide figures (design constants) */

export const CATALOG = {
  products: 2418,
  low: 12,
  out: 3,
  batches: 6912,
  expired: 1,
  in30: 6,
  in90: 38,
  in90Value: 9840,
  /** Stock value at cost per branch (SAR 1,284,300 in all). */
  value: { olaya: 612900, malaz: 401200, jeddah: 270200 } as Record<BranchId, number>,
  turnsDays: 38,
}

/* ------------------------------------------------------------------ transfers */

export type TransferStatus = "requested" | "onTheWay" | "received"
export type Transfer = {
  id: string
  from: BranchId
  to: BranchId
  productId: string
  batchNo?: string
  qty: number
  status: TransferStatus
  coldBox: boolean
  driver?: Bi
  receivedBy?: Bi
  at: string
}

export const TRANSFERS: Transfer[] = [
  { id: "TR-2611-031", from: "malaz", to: "jeddah", productId: "insulin-glargine-5", batchNo: "B-24288", qty: 10, status: "onTheWay", coldBox: true, driver: { en: "Saeed", ar: "سعيد" }, at: "2026-11-25T08:40" },
  { id: "TR-2611-030", from: "olaya", to: "malaz", productId: "vitamin-d3", batchNo: "B-24020", qty: 40, status: "received", coldBox: false, receivedBy: { en: "Majed", ar: "ماجد" }, at: "2026-11-24T13:10" },
  { id: "TR-2611-029", from: "malaz", to: "olaya", productId: "glucose-strips-50", qty: 30, status: "requested", coldBox: false, at: "2026-11-24T10:05" },
]
export const NEXT_TRANSFER = 32

/* ------------------------------------------------------------------ counts */

export type CountLine = { productId: string; system: number; counted?: number; damaged?: number }
export type CountStatus = "running" | "paused" | "awaitingApproval" | "finished"
export type StockCount = {
  id: string
  branch: BranchId
  area: Bi
  /** Title form of the area ("Olaya pharmacy shelves A1–A9"). */
  areaTitle: Bi
  blind: boolean
  counters: string[]
  total: number
  counted: number
  lines: CountLine[]
  /** Differences in the counted items the page doesn't list (design: 4 items, SAR 312 net short in all). */
  hidden: { items: number; value: number }
  status: CountStatus
  startedAt: string
}

export const COUNTERS: Record<string, Bi> = {
  nora: { en: "Nora", ar: "نورة" },
  majed: { en: "Majed", ar: "ماجد" },
  saeed: { en: "Saeed", ar: "سعيد" },
  huda: { en: "Huda", ar: "هدى" },
}

export const AREAS: { id: string; name: Bi; title: (b: Bi) => Bi; items: number }[] = [
  {
    id: "pharmacy-a",
    name: { en: "Pharmacy shelves A1–A9", ar: "رفوف الصيدلية A1–A9" },
    title: (b) => ({ en: `${b.en} pharmacy shelves A1–A9`, ar: `رفوف صيدلية ${b.ar} A1–A9` }),
    items: 400,
  },
  {
    id: "pharmacy-b",
    name: { en: "Pharmacy shelves B1–B6", ar: "رفوف الصيدلية B1–B6" },
    title: (b) => ({ en: `${b.en} pharmacy shelves B1–B6`, ar: `رفوف صيدلية ${b.ar} B1–B6` }),
    items: 260,
  },
  {
    id: "store",
    name: { en: "Store room", ar: "المستودع" },
    title: (b) => ({ en: `${b.en} store room`, ar: `مستودع ${b.ar}` }),
    items: 180,
  },
  {
    id: "optical",
    name: { en: "Optical shelves", ar: "رفوف البصريات" },
    title: (b) => ({ en: `${b.en} optical shelves`, ar: `رفوف بصريات ${b.ar}` }),
    items: 90,
  },
]

export const COUNTS: StockCount[] = [
  {
    id: "CNT-2611-014",
    branch: "olaya",
    area: AREAS[0].name,
    areaTitle: AREAS[0].title(BRANCH_NAME.olaya),
    blind: true,
    counters: ["nora", "majed"],
    total: 400,
    counted: 248,
    lines: [
      { productId: "amlodipine-5", system: 46, counted: 46 },
      { productId: "glucose-strips-50", system: 11, counted: 9 },
      { productId: "tramadol-50", system: 40, counted: 40 },
      { productId: "sunscreen-spf50", system: 24, counted: 22, damaged: 1 },
      { productId: "omega-3-60", system: 18, counted: 19 },
    ],
    hidden: { items: 1, value: 138 },
    status: "running",
    startedAt: "2026-11-25T07:00",
  },
]
export const NEXT_COUNT = 15
/** Differences above this value (SAR, at cost) need the branch manager to approve the count. */
export const COUNT_APPROVAL_OVER = 500

/* ------------------------------------------------------------------ suppliers */

export type Supplier = {
  id: string
  name: string
  /** Arabic trading name (v16.0); `name` stays the English one. */
  nameAr?: string
  about: Bi
  products?: number
  cr: string
  vat: string
  ordersEmail: string
  payDays: number
  leadDays: number
  fillRate90d: number
  owed: number
}

export const SUPPLIERS: Supplier[] = [
  { id: "gulf", name: "Gulf Pharma Distribution", nameAr: "الخليج لتوزيع الأدوية", about: { en: "Medicines", ar: "أدوية" }, products: 1120, cr: "1010445566", vat: "300112233400003", ordersEmail: "orders@gulfpharma.example", payDays: 30, leadDays: 2, fillRate90d: 98, owed: 42300 },
  { id: "medico", name: "Medico Supplies", nameAr: "ميديكو للتوريدات", about: { en: "Supplies and diabetes", ar: "مستلزمات وسكري" }, cr: "1010778899", vat: "300445566700003", ordersEmail: "po@medico.example", payDays: 45, leadDays: 4, fillRate90d: 91, owed: 6410 },
  { id: "vision", name: "Vision Optics Trading", about: { en: "Lenses and frames", ar: "عدسات وإطارات" }, cr: "4030112233", vat: "300998877600003", ordersEmail: "sales@visionoptics.example", payDays: 30, leadDays: 5, fillRate90d: 96, owed: 0 },
  // v16.0: the Pharmacy designs' other two medicine suppliers.
  { id: "najd", name: "Najd Medical Trading", nameAr: "نجد للتجارة الطبية", about: { en: "Medicines", ar: "أدوية" }, cr: "1010556677", vat: "300223344500003", ordersEmail: "orders@najdmedical.example", payDays: 30, leadDays: 3, fillRate90d: 95, owed: 8150 },
  { id: "redsea", name: "Red Sea Pharma", nameAr: "البحر الأحمر للأدوية", about: { en: "Medicines", ar: "أدوية" }, cr: "4030667788", vat: "300887766500003", ordersEmail: "po@redseapharma.example", payDays: 60, leadDays: 5, fillRate90d: 89, owed: 0 },
  { id: "derma", name: "DermaCare Arabia", about: { en: "Skin care", ar: "عناية بالبشرة" }, cr: "1010334455", vat: "300667788900003", ordersEmail: "orders@dermacare.example", payDays: 30, leadDays: 3, fillRate90d: 99, owed: 3880 },
]
/** Fill rates under this are shown in the warning colour. */
export const FILL_RATE_WARN = 95

/* ------------------------------------------------------------------ purchase orders */

export type POStatus = "draft" | "awaitingApproval" | "sent" | "partlyReceived" | "received"
export type POLine = {
  /** A product in the catalogue, or a named line for items outside the sample catalogue. */
  productId?: string
  name?: Bi
  ordered: number
  received?: number
  cost: number
  batchNo?: string
  expiry?: string
}
export type PurchaseOrder = {
  id: string
  supplierId: string
  branch: BranchId
  status: POStatus
  /** The draft was filled from reorder points. */
  suggested?: boolean
  /** Items line for lists when the order isn't per product ("Contact lenses"). */
  itemsLabel?: Bi
  lines: POLine[]
  deliveryNote?: string
  /** A delivery is scanned in (received numbers, batches) and waits for Confirm receipt before stock goes in. */
  pendingDelivery?: boolean
  /** The supplier bill was paid in Billing (the order then counts as closed). */
  billPaid?: boolean
  supplierBill?: { no: string; due: string; matches: boolean }
  createdAt: string
  eta?: string
}

const L = (name: Bi, ordered: number, cost: number): POLine => ({ name, ordered, cost })

export const PURCHASE_ORDERS: PurchaseOrder[] = [
  {
    id: "PO-2611-022",
    supplierId: "gulf",
    branch: "olaya",
    status: "draft",
    suggested: true,
    createdAt: "2026-11-25T06:00",
    // 12 items below reorder point at Olaya: SAR 18,240.
    lines: [
      { productId: "amlodipine-5", ordered: 120, cost: 11.2 },
      { productId: "insulin-glargine-5", ordered: 50, cost: 121 },
      { productId: "vitamin-c-1000", ordered: 60, cost: 18 },
      { productId: "saline-nasal", ordered: 30, cost: 9 },
      L({ en: "Metformin 500 mg · 50 tabs", ar: "ميتفورمين 500 ملغ · 50 حبة" }, 240, 8.5),
      L({ en: "Atorvastatin 20 mg · 30 tabs", ar: "أتورفاستاتين 20 ملغ · 30 حبة" }, 90, 21),
      L({ en: "Omeprazole 20 mg · 14 caps", ar: "أوميبرازول 20 ملغ · 14 كبسولة" }, 100, 9.6),
      L({ en: "Paracetamol 500 mg · 24 tabs", ar: "باراسيتامول 500 ملغ · 24 حبة" }, 200, 3.2),
      L({ en: "Amoxicillin 500 mg · 21 caps", ar: "أموكسيسيلين 500 ملغ · 21 كبسولة" }, 80, 11.5),
      L({ en: "Losartan 50 mg · 30 tabs", ar: "لوسارتان 50 ملغ · 30 حبة" }, 90, 23),
      L({ en: "Salbutamol inhaler", ar: "بخاخ سالبيوتامول" }, 40, 14.5),
      L({ en: "Cetirizine 10 mg · 20 tabs", ar: "سيتريزين 10 ملغ · 20 حبة" }, 66, 6),
    ],
  },
  {
    id: "PO-2611-021",
    supplierId: "medico",
    branch: "malaz",
    status: "partlyReceived",
    createdAt: "2026-11-19T11:20",
    deliveryNote: "DN-77412",
    pendingDelivery: true,
    supplierBill: { no: "MS-INV-88213", due: "2026-12-25", matches: true },
    // 8 items, 250 units, SAR 6,410 — 238 received (SAR 5,822), 12 pen needles on back-order (SAR 588).
    lines: [
      { productId: "glucose-strips-50", ordered: 60, received: 60, cost: 52, batchNo: "B-24501", expiry: "2028-06-30" },
      { productId: "lancets-100", ordered: 40, received: 40, cost: 18, batchNo: "B-24498", expiry: "2029-03-31" },
      { productId: "pen-needles-100", ordered: 30, received: 18, cost: 49, batchNo: "B-24470", expiry: "2028-09-30" },
      { productId: "nitrile-gloves-100", ordered: 100, received: 100, cost: 9.5, batchNo: "B-24466" },
      { name: { en: "Alcohol swabs · 100", ar: "مسحات كحول · 100" }, ordered: 10, received: 10, cost: 6, batchNo: "B-24480", expiry: "2029-01-31" },
      { name: { en: "Syringes 5 ml · 100", ar: "حقن 5 مل · 100" }, ordered: 5, received: 5, cost: 10, batchNo: "B-24477", expiry: "2030-05-31" },
      { name: { en: "Sterile gauze · 10", ar: "شاش معقم · 10" }, ordered: 3, received: 3, cost: 8, batchNo: "B-24459", expiry: "2029-10-31" },
      { name: { en: "Thermometer covers · 50", ar: "أغطية ميزان الحرارة · 50" }, ordered: 2, received: 2, cost: 8, batchNo: "B-24440" },
    ],
  },
  {
    id: "PO-2611-019",
    supplierId: "gulf",
    branch: "jeddah",
    status: "sent",
    createdAt: "2026-11-23T09:15",
    eta: "2026-11-26",
    // 20 items, SAR 24,980.
    lines: [
      { productId: "insulin-glargine-5", ordered: 40, cost: 121 },
      { productId: "amlodipine-5", ordered: 90, cost: 11.2 },
      { productId: "tramadol-50", ordered: 30, cost: 13 },
      { productId: "vitamin-c-1000", ordered: 40, cost: 18 },
      { productId: "saline-nasal", ordered: 30, cost: 9 },
      { productId: "vitamin-d3", ordered: 40, cost: 24 },
      L({ en: "Metformin 500 mg · 50 tabs", ar: "ميتفورمين 500 ملغ · 50 حبة" }, 120, 8.5),
      L({ en: "Atorvastatin 20 mg · 30 tabs", ar: "أتورفاستاتين 20 ملغ · 30 حبة" }, 90, 21),
      L({ en: "Omeprazole 20 mg · 14 caps", ar: "أوميبرازول 20 ملغ · 14 كبسولة" }, 100, 9.6),
      L({ en: "Paracetamol 500 mg · 24 tabs", ar: "باراسيتامول 500 ملغ · 24 حبة" }, 200, 3.2),
      L({ en: "Amoxicillin 500 mg · 21 caps", ar: "أموكسيسيلين 500 ملغ · 21 كبسولة" }, 80, 11.5),
      L({ en: "Losartan 50 mg · 30 tabs", ar: "لوسارتان 50 ملغ · 30 حبة" }, 90, 23),
      L({ en: "Salbutamol inhaler", ar: "بخاخ سالبيوتامول" }, 50, 14.5),
      L({ en: "Cetirizine 10 mg · 20 tabs", ar: "سيتريزين 10 ملغ · 20 حبة" }, 80, 6),
      L({ en: "Ibuprofen 400 mg · 20 tabs", ar: "إيبوبروفين 400 ملغ · 20 حبة" }, 120, 5.5),
      L({ en: "Insulin aspart pen · 5", ar: "قلم إنسولين أسبارت · 5" }, 30, 132),
      L({ en: "Azithromycin 250 mg · 6 tabs", ar: "أزيثرومايسين 250 ملغ · 6 حبات" }, 60, 16),
      L({ en: "Bisoprolol 5 mg · 30 tabs", ar: "بيسوبرولول 5 ملغ · 30 حبة" }, 60, 14),
      L({ en: "Pantoprazole 40 mg · 14 tabs", ar: "بانتوبرازول 40 ملغ · 14 حبة" }, 80, 12.4),
      L({ en: "Oral rehydration salts · 10", ar: "أملاح الإرواء · 10" }, 135, 5),
    ],
  },
  {
    id: "PO-2611-015",
    supplierId: "vision",
    branch: "olaya",
    status: "received",
    itemsLabel: { en: "Contact lenses", ar: "عدسات" },
    createdAt: "2026-11-12T10:00",
    deliveryNote: "DN-30871",
    supplierBill: { no: "VOT-INV-5512", due: "2026-12-17", matches: true },
    // SAR 9,600 · received in full.
    lines: [
      { productId: "lenses-monthly-6", ordered: 80, received: 80, cost: 72, batchNo: "L-5521", expiry: "2028-03-31" },
      L({ en: "Daily contact lenses · 30", ar: "عدسات يومية · 30" }, 40, 96),
    ].map((l) => ({ ...l, received: l.received ?? l.ordered, batchNo: l.batchNo ?? "L-5544", expiry: l.expiry ?? "2028-07-31" })),
  },
]
export const NEXT_PO = 23
/** Purchase orders over this total (SAR) need the pharmacy manager to approve before they're sent. */
export const PO_APPROVAL_OVER = 15000
