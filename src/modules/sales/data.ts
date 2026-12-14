import type { Bi } from "@/lib/mock/bi"
import type { BranchId, Category } from "@/modules/stock/data"

/*
 * Sales (FigCraft page "Sales", v11.0): counter (POS), pharmacy dispensing, orders from every channel, subscriptions,
 * business accounts, offers and loyalty. Products, prices, batches and stock come from the Stock module; Sales only keeps
 * what it sells. Demo clock: Wed 25 Nov 2026, Olaya branch.
 */

export const SALES_TODAY = "2026-11-25"
export const HOME_BRANCH: BranchId = "olaya"
/** Receipt prefix per branch: R-OLY-118420. */
export const BRANCH_CODE: Record<BranchId, string> = { olaya: "OLY", malaz: "MLZ", jeddah: "JED" }

/* ------------------------------------------------------------------ customers (patients the counter knows) */

export type Insurance = { insurer: Bi; class: string; /** Share the insurer pays on covered items (0.8 = 80%). */ cover: number }
export type Customer = {
  id: string
  name: Bi
  short: Bi
  initials: string
  mrn: string
  mobile: string
  /** Patient file in Patients (link from Sales). */
  patientId?: string
  age?: number
  sex?: "m" | "f"
  insurance?: Insurance
  allergies?: Bi
  points: number
  orders?: number
}

const BUPA: Bi = { en: "Bupa", ar: "بوبا" }
export const CUSTOMERS: Customer[] = [
  { id: "sara", name: { en: "Sara Ahmed", ar: "سارة أحمد" }, short: { en: "Sara", ar: "سارة" }, initials: "SA", mrn: "MRN-23118", mobile: "0551234567", patientId: "004812", sex: "f", insurance: { insurer: BUPA, class: "B", cover: 0.8 }, points: 1240 },
  {
    id: "fahad",
    name: { en: "Fahad Al-Dosari", ar: "فهد الدوسري" },
    short: { en: "Fahad", ar: "فهد" },
    initials: "FD",
    mrn: "MRN-17654",
    mobile: "0559300128",
    patientId: "004891",
    age: 54,
    sex: "m",
    insurance: { insurer: { en: "Bupa Arabia", ar: "بوبا العربية" }, class: "B", cover: 0.8 },
    allergies: { en: "Penicillin", ar: "البنسلين" },
    points: 2860,
  },
  { id: "reem", name: { en: "Reem Al-Mutairi", ar: "ريم المطيري" }, short: { en: "Reem", ar: "ريم" }, initials: "RM", mrn: "MRN-23001", mobile: "0554412093", sex: "f", insurance: { insurer: { en: "Tawuniya", ar: "التعاونية" }, class: "A", cover: 0.8 }, points: 640, orders: 8 },
  { id: "huda", name: { en: "Huda Al-Shehri", ar: "هدى الشهري" }, short: { en: "Huda", ar: "هدى" }, initials: "HS", mrn: "MRN-21877", mobile: "0507719034", sex: "f", points: 1980 },
  { id: "abdulaziz", name: { en: "Abdulaziz Al-Khaldi", ar: "عبدالعزيز الخالدي" }, short: { en: "Abdulaziz", ar: "عبدالعزيز" }, initials: "AK", mrn: "MRN-19240", mobile: "0533018842", sex: "m", insurance: { insurer: BUPA, class: "C", cover: 0.8 }, points: 410 },
  { id: "nasser", name: { en: "Nasser Al-Otaibi", ar: "ناصر العتيبي" }, short: { en: "Nasser", ar: "ناصر" }, initials: "NO", mrn: "MRN-24410", mobile: "0561200347", sex: "m", points: 0 },
  { id: "mona", name: { en: "Mona Al-Qahtani", ar: "منى القحطاني" }, short: { en: "Mona", ar: "منى" }, initials: "MQ", mrn: "MRN-22015", mobile: "0548820116", sex: "f", points: 220 },
  { id: "omar", name: { en: "Omar Al-Shehri", ar: "عمر الشهري" }, short: { en: "Omar", ar: "عمر" }, initials: "OS", mrn: "MRN-20733", mobile: "0590041722", sex: "m", insurance: { insurer: BUPA, class: "B", cover: 0.8 }, points: 3410 },
  { id: "mutairi", name: { en: "Al-Mutairi family", ar: "عائلة المطيري" }, short: { en: "Al-Mutairi family", ar: "عائلة المطيري" }, initials: "AM", mrn: "MRN-23002", mobile: "0554412090", points: 5120 },
]

/* ------------------------------------------------------------------ counter */

/** The counter grid as drawn (first 8 on desktop, 6 on tablet and mobile); the rest come by search or category. */
export const COUNTER_GRID = ["paracetamol-500", "amlodipine-5", "vitamin-d3-50000", "glucose-strips-50", "lenses-monthly-6", "sunscreen-spf50", "omega-3-60", "bandage-roll-10"]
export const COUNTER_CATEGORIES: (Category | "all")[] = ["all", "medicines", "vitamins", "diabetes", "optical", "skin", "supplies"]
/** Insurers cover diabetes supplies sold at the counter (prescription medicines go through Pharmacy). */
export const COVERED_AT_COUNTER: Category[] = ["diabetes"]

/** Services and packages: what the counter sells at a branch where Stock is off (no products kept there). */
export type Service = { id: string; name: Bi; price: number; vatRate: 0 | 15 }
export const SERVICES: Service[] = [
  { id: "svc-flu", name: { en: "Flu vaccine", ar: "لقاح الإنفلونزا" }, price: 95, vatRate: 15 },
  { id: "svc-bp", name: { en: "Blood pressure check", ar: "قياس الضغط" }, price: 30, vatRate: 15 },
  { id: "svc-blood", name: { en: "Blood test package", ar: "باقة تحاليل الدم" }, price: 250, vatRate: 15 },
  { id: "svc-checkup", name: { en: "Annual check-up package", ar: "باقة الفحص السنوي" }, price: 450, vatRate: 15 },
]

export type CartLine = { productId: string; qty: number }
/** The sale on the counter when the screen opens (as drawn): Sara Ahmed with three items. */
export const OPEN_CART: { customerId?: string; lines: CartLine[] } = {
  customerId: "sara",
  lines: [
    { productId: "vitamin-d3-50000", qty: 2 },
    { productId: "glucose-strips-50", qty: 1 },
    { productId: "sunscreen-spf50", qty: 1 },
  ],
}
export const NEXT_RECEIPT = 118421
export const NEXT_CREDIT_NOTE = 441
/** A receipt the Return dialog finds (yesterday, cash). */
export const PAST_RECEIPTS: { id: string; productId: string; qty: number; price: number; paid: "cash" | "card"; when: Bi; unopened: boolean }[] = [
  { id: "R-OLY-118402", productId: "sunscreen-spf50", qty: 1, price: 89, paid: "cash", when: { en: "Yesterday", ar: "أمس" }, unopened: true },
  { id: "R-OLY-118399", productId: "paracetamol-500", qty: 2, price: 6, paid: "card", when: { en: "Yesterday", ar: "أمس" }, unopened: true },
]

/* ------------------------------------------------------------------ pharmacy */

export type RxStatus = "new" | "preparing" | "check" | "ready" | "handedOver"
export const RX_FLOW: RxStatus[] = ["new", "preparing", "check", "ready", "handedOver"]
export type RxItem = {
  productId: string
  dose: Bi
  qty: number
  /** Insurer share on this item (0.8); undefined = the patient pays it all. */
  cover?: number
  /** Waiting for the insurer's approval. */
  needsApproval?: boolean
  /** Cheaper generic the doctor allowed ("substitution allowed"). */
  generic?: string
  /** Swapped to the generic (product id it was swapped from). */
  substitutedFrom?: string
}
export type Rx = {
  id: string
  source: "records" | "wasfaty"
  customerId: string
  prescriber: Bi
  /** "Bupa" / "cash" / "Tawuniya" on the queue line. */
  payer: Bi
  at: string
  items: RxItem[]
  status: RxStatus
  /** Boxes to scan for SFDA track & trace (RSD) and how many are done. */
  serials: { total: number; scanned: number }
  approval?: { item: string; sentAt: string }
  counselling?: Bi[]
  /** Items dispensed later (after the insurer approves). */
  later?: string[]
  /** v16.0: what was handed over, per item: the batch it left, that batch's cost (when it has one) and the line price. */
  dispensed?: { productId: string; batchId?: string; unitCost?: number; unitPrice: number }[]
}

const DR_KHALED: Bi = { en: "Dr. Khaled Mansour · cardiology", ar: "د. خالد منصور · القلب" }
export const PRESCRIPTIONS: Rx[] = [
  {
    id: "RX-2611-0844",
    source: "records",
    customerId: "fahad",
    prescriber: DR_KHALED,
    payer: BUPA,
    at: "2026-11-25T09:58",
    items: [
      { productId: "amlodipine-5", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" }, qty: 30, cover: 0.8 },
      { productId: "aspocid-81", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" }, qty: 30, cover: 0.8, generic: "aspirin-81" },
      { productId: "atorvastatin-20", dose: { en: "1 tab at night · 30 days", ar: "حبة بالليل · 30 يوم" }, qty: 30, cover: 0.8, needsApproval: true },
    ],
    status: "new",
    serials: { total: 3, scanned: 2 },
    approval: { item: "atorvastatin-20", sentAt: "10:02" },
    counselling: [
      { en: "Take amlodipine at the same time every day.", ar: "ياخذ الأملوديبين بنفس الوقت كل يوم." },
      { en: "Atorvastatin at night. Avoid grapefruit.", ar: "الأتورفاستاتين بالليل، ويبتعد عن الجريب فروت." },
      { en: "Refill in 30 days · offer the monthly refill plan", ar: "التعبئة بعد 30 يوم · اعرض عليه خطة التعبئة الشهرية" },
    ],
  },
  {
    id: "WSF-55120398",
    source: "wasfaty",
    customerId: "nasser",
    prescriber: { en: "Wasfaty · King Fahad Hospital", ar: "وصفتي · مستشفى الملك فهد" },
    payer: { en: "cash", ar: "كاش" },
    at: "2026-11-25T10:04",
    items: [
      { productId: "paracetamol-500", dose: { en: "1 tab every 6 hours when needed", ar: "حبة كل 6 ساعات عند الحاجة" }, qty: 24 },
      { productId: "vitamin-d3-50000", dose: { en: "1 cap a week · 4 weeks", ar: "كبسولة بالأسبوع · 4 أسابيع" }, qty: 4 },
    ],
    status: "preparing",
    serials: { total: 2, scanned: 0 },
  },
  {
    id: "RX-2611-0839",
    source: "records",
    customerId: "mona",
    prescriber: { en: "Dr. Sami Al-Otaibi · cardiology", ar: "د. سامي العتيبي · القلب" },
    payer: { en: "cash", ar: "كاش" },
    at: "2026-11-25T09:05",
    items: [{ productId: "tramadol-50", dose: { en: "1 cap twice a day · 10 days", ar: "كبسولة مرتين باليوم · 10 أيام" }, qty: 20 }],
    status: "check",
    serials: { total: 1, scanned: 1 },
  },
  {
    id: "RX-2611-0831",
    source: "records",
    customerId: "reem",
    prescriber: { en: "Dr. Lama Al-Harbi · pediatrics", ar: "د. لمى الحربي · الأطفال" },
    payer: { en: "Tawuniya", ar: "التعاونية" },
    at: "2026-11-25T08:40",
    items: [
      { productId: "paracetamol-500", dose: { en: "Half a tab every 6 hours", ar: "نص حبة كل 6 ساعات" }, qty: 24, cover: 0.8 },
      { productId: "saline-nasal", dose: { en: "2 sprays 3 times a day", ar: "بختين 3 مرات باليوم" }, qty: 1, cover: 0.8 },
    ],
    status: "ready",
    serials: { total: 2, scanned: 2 },
  },
  {
    id: "RX-2611-0826",
    source: "records",
    customerId: "omar",
    prescriber: DR_KHALED,
    payer: BUPA,
    at: "2026-11-25T08:10",
    items: [
      { productId: "amlodipine-5", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" }, qty: 30, cover: 0.8 },
      { productId: "aspirin-81", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" }, qty: 30, cover: 0.8 },
      { productId: "atorvastatin-20", dose: { en: "1 tab at night · 30 days", ar: "حبة بالليل · 30 يوم" }, qty: 30, cover: 0.8 },
      { productId: "omega-3-60", dose: { en: "1 cap daily", ar: "كبسولة يومياً" }, qty: 60 },
    ],
    status: "handedOver",
    serials: { total: 3, scanned: 3 },
  },
]

/** Queue tiles (design figures for the whole day; this session's dispensing moves them). */
export const PHARMACY = { waiting: 9, longestMin: 14, ready: 4, dispensedToday: 86, approvals: 2 }

/** Controlled drugs register: every controlled dispense with the ID check, and the shelf vs system balance. */
export type RegisterEntry = { at: string; productId: string; qty: number; patient: Bi; rx: string }
export const REGISTER: RegisterEntry[] = [
  { at: "09:12", productId: "tramadol-50", qty: 20, patient: { en: "Mona Al-Qahtani", ar: "منى القحطاني" }, rx: "RX-2611-0839" },
  { at: "08:40", productId: "pregabalin-75", qty: 28, patient: { en: "Saleh Al-Ghamdi", ar: "صالح الغامدي" }, rx: "WSF-55119420" },
]

/* ------------------------------------------------------------------ orders (all channels) */

export type Channel = "counter" | "online" | "business" | "subscription"
export const CHANNELS: Channel[] = ["counter", "online", "business", "subscription"]
export type OrderStatus =
  | "toPack"
  | "packed"
  | "outForDelivery"
  | "delivered"
  | "readyForPickup"
  | "pickedUp"
  | "invoiced"
  | "paid"
  | "paymentFailed"
  | "overdue"
  | "cancelled"

/**
 * v16.0: a product line sold at the counter also keeps the batch it left (`batchId`), that batch's cost (`unitCost`, when
 * the batch has one) and the real price (`unitPrice`), so batch P&L can read it. Older lines don't have them.
 */
export type OrderLine = { productId?: string; name?: Bi; qty: number; price: number; shelf?: string; picked?: boolean; batchId?: string; unitCost?: number; unitPrice?: number }
export type Order = {
  id: string
  channel: Channel
  customer: Bi
  customerId?: string
  accountId?: string
  /** ISO date-time; "Today 08:12" / "Yesterday" / "7 Nov" in the list. */
  at: string
  /** Second line of the channel cell: "App · delivery", "Account · on credit", "Counter · Olaya", the plan. */
  how: Bi
  /** Items cell when it isn't a count ("120 first-aid kits"). */
  summary?: Bi
  items: number
  lines: OrderLine[]
  coupon?: { code: string; rate: number }
  /** Paid with (Apple Pay, mada, on credit). */
  paidWith?: Bi
  status: OrderStatus
  branch: BranchId
  fulfilment?: { kind: "delivery" | "pickup"; address?: Bi; slot?: Bi; driver?: string; promisedBy?: string; cold: boolean }
  /** Step times (Paid · Packing · Out for delivery · Delivered). */
  times?: Partial<Record<"paid" | "packing" | "out" | "delivered", string>>
  /** Explicit total (business, subscription, counter); online orders add up their lines. */
  total?: number
  /** v12.1: who took the money and in which Treasury shift (counter sales). */
  cashier?: string
  shift?: string
  /** v12.1: a discount taken off at the counter (SAR). */
  discount?: number
  /** v12.1: the receipt printed for it (counter sales are their own receipt). */
  receipt?: string
}

export const DRIVERS: Record<string, Bi> = {
  saeed: { en: "Saeed · Olaya", ar: "سعيد · العليا" },
  turki: { en: "Turki · Olaya", ar: "تركي · العليا" },
  courier: { en: "Courier · Aramex", ar: "شركة توصيل · أرامكس" },
}
export const FREE_DELIVERY_OVER = 200
export const DELIVERY_FEE = 15

export const ORDERS: Order[] = [
  {
    id: "SO-2611-0412",
    channel: "online",
    customer: { en: "Reem Al-Mutairi", ar: "ريم المطيري" },
    customerId: "reem",
    at: "2026-11-25T08:12",
    how: { en: "App · delivery", ar: "التطبيق · توصيل" },
    items: 4,
    lines: [
      { productId: "glucose-strips-50", qty: 2, price: 79, shelf: "A3-1", picked: true },
      { productId: "lancets-100", qty: 1, price: 35, shelf: "A4-3", picked: true },
      { productId: "vitamin-d3-50000", qty: 1, price: 39, shelf: "A5-5" },
      { productId: "sunscreen-spf50", qty: 1, price: 89, shelf: "A6-7" },
    ],
    coupon: { code: "NOOR10", rate: 0.1 },
    paidWith: { en: "Apple Pay", ar: "Apple Pay" },
    status: "toPack",
    branch: "olaya",
    fulfilment: { kind: "delivery", address: { en: "Al Nakheel · Riyadh", ar: "النخيل · الرياض" }, slot: { en: "Today 12:00–14:00", ar: "اليوم 12:00–14:00" }, driver: "saeed", promisedBy: "14:00", cold: false },
    times: { paid: "08:12", packing: "08:30" },
  },
  {
    id: "SO-2611-0411",
    channel: "business",
    customer: { en: "Najd Logistics Co.", ar: "شركة نجد للخدمات اللوجستية" },
    accountId: "najd",
    at: "2026-11-25T07:40",
    how: { en: "Account · on credit", ar: "حساب · آجل" },
    summary: { en: "120 first-aid kits", ar: "120 شنطة إسعافات" },
    items: 120,
    lines: [{ name: { en: "First-aid kit · workplace", ar: "شنطة إسعافات · مكاتب" }, qty: 120, price: 120 }],
    paidWith: { en: "On credit · 30 days", ar: "آجل · 30 يوم" },
    status: "invoiced",
    branch: "olaya",
    total: 14400,
  },
  {
    id: "SO-2611-0409",
    channel: "subscription",
    customer: { en: "Huda Al-Shehri", ar: "هدى الشهري" },
    customerId: "huda",
    at: "2026-11-25T06:00",
    how: { en: "Diabetes care box", ar: "صندوق رعاية السكري" },
    items: 6,
    lines: [
      { productId: "glucose-strips-50", qty: 2, price: 0 },
      { productId: "lancets-100", qty: 2, price: 0 },
      { productId: "vitamin-d3-50000", qty: 1, price: 0 },
      { name: { en: "Foot cream · 100 ml", ar: "كريم قدم · 100 مل" }, qty: 1, price: 0 },
    ],
    paidWith: { en: "Card ·· 0921 · expired", ar: "بطاقة ·· 0921 · منتهية" },
    status: "paymentFailed",
    branch: "olaya",
    fulfilment: { kind: "delivery", address: { en: "Al Yasmin · Riyadh", ar: "الياسمين · الرياض" }, slot: { en: "Today 16:00–18:00", ar: "اليوم 16:00–18:00" }, cold: false },
    total: 149,
  },
  {
    id: "SO-2611-0406",
    channel: "online",
    customer: { en: "Abdulaziz Al-Khaldi", ar: "عبدالعزيز الخالدي" },
    customerId: "abdulaziz",
    at: "2026-11-24T19:20",
    how: { en: "Website · pick up at Malaz", ar: "الموقع · استلام من الملز" },
    items: 2,
    lines: [
      { productId: "omega-3-60", qty: 1, price: 62, shelf: "B2-4", picked: true },
      { productId: "vitamin-c-1000", qty: 1, price: 30, shelf: "B2-6", picked: true },
      { productId: "paracetamol-500", qty: 1, price: 6, shelf: "A1-2", picked: true },
    ],
    paidWith: { en: "mada", ar: "مدى" },
    status: "readyForPickup",
    branch: "malaz",
    fulfilment: { kind: "pickup", cold: false },
    times: { paid: "19:20", packing: "20:05" },
    total: 118,
  },
  {
    id: "R-OLY-118420",
    channel: "counter",
    customer: { en: "Walk-in", ar: "مراجع" },
    at: "2026-11-25T10:31",
    how: { en: "Counter · Olaya", ar: "الكاونتر · العليا" },
    items: 3,
    lines: [
      { productId: "paracetamol-500", qty: 2, price: 6 },
      { productId: "sunscreen-spf50", qty: 1, price: 89 },
      { productId: "bandage-roll-10", qty: 1, price: 8.5 },
    ],
    paidWith: { en: "mada", ar: "مدى" },
    status: "paid",
    branch: "olaya",
    total: 151.65,
  },
  {
    id: "SO-2611-0398",
    channel: "business",
    customer: { en: "Al Waha Hotels", ar: "فنادق الواحة" },
    accountId: "waha",
    at: "2026-11-07T11:00",
    how: { en: "Account · on credit", ar: "حساب · آجل" },
    summary: { en: "Linen and supplies", ar: "مفارش ومستلزمات" },
    items: 14,
    lines: [
      { name: { en: "Guest clinic supplies", ar: "مستلزمات عيادة النزلاء" }, qty: 1, price: 4200 },
      { productId: "nitrile-gloves-100", qty: 40, price: 20 },
      { productId: "bandage-roll-10", qty: 40, price: 7 },
      { name: { en: "Linen set", ar: "طقم مفارش" }, qty: 4, price: 230 },
    ],
    paidWith: { en: "On credit · 30 days", ar: "آجل · 30 يوم" },
    status: "overdue",
    branch: "olaya",
    total: 6200,
  },
]
/** Orders today across every channel (the list shows a page of them; Show more loads the next). */
export const ORDERS_TODAY = 214
/** Online orders not packed yet, all branches (tab count "Orders 5"). */
export const ONLINE_TO_PACK = 5
export const NEXT_SO = 415

/** Earlier counter receipts today (Show more). */
export const MORE_RECEIPTS: Order[] = Array.from({ length: 40 }, (_, i) => {
  const n = 118419 - i
  const mins = 10 * 60 + 24 - i * 7
  const hh = String(Math.floor(mins / 60)).padStart(2, "0")
  const mm = String(mins % 60).padStart(2, "0")
  const pick = [
    { productId: "paracetamol-500", price: 6 },
    { productId: "vitamin-c-1000", price: 32 },
    { productId: "sunscreen-spf50", price: 89 },
    { productId: "omega-3-60", price: 65 },
    { productId: "bandage-roll-10", price: 8.5 },
  ][i % 5]
  const qty = (i % 3) + 1
  const vat = pick.productId === "paracetamol-500" ? 0 : 0.15
  return {
    id: `R-OLY-${n}`,
    channel: "counter",
    customer: { en: "Walk-in", ar: "مراجع" },
    at: `2026-11-25T${hh}:${mm}`,
    how: { en: "Counter · Olaya", ar: "الكاونتر · العليا" },
    items: qty,
    lines: [{ productId: pick.productId, qty, price: pick.price }],
    paidWith: i % 4 === 0 ? { en: "Cash", ar: "كاش" } : { en: "mada", ar: "مدى" },
    status: "paid",
    branch: "olaya",
    total: Math.round(pick.price * qty * (1 + vat) * 100) / 100,
  } satisfies Order
})

/* ------------------------------------------------------------------ subscriptions */

export type Plan = {
  id: string
  name: Bi
  /** Name in the subscribers list ("Family membership"); defaults to `name`. */
  short?: Bi
  about: Bi
  icon: "repeat" | "health" | "people"
  /** null = free (discount and delivery only). */
  price: number | null
  repeats: "month" | "year"
  itemDiscount: number
  freeDelivery: boolean
  reminder: boolean
  active: number
  /** v12.3: off = keeps its subscribers but can't be picked for new ones. */
  openForSignups?: boolean
  /** v12.3: an ended plan leaves the cards and pickers but stays in reports and old orders. */
  status?: "active" | "ended"
  endedAt?: string
  createdAt?: string
  createdBy?: Bi
}
export const PLANS: Plan[] = [
  { id: "monthly", name: { en: "Monthly refill", ar: "التعبئة الشهرية" }, about: { en: "Your regular medicines, every month", ar: "أدويتك الثابتة كل شهر" }, icon: "repeat", price: null, repeats: "month", itemDiscount: 10, freeDelivery: true, reminder: true, active: 412 },
  { id: "diabetes", name: { en: "Diabetes care box", ar: "صندوق رعاية السكري" }, about: { en: "Strips, lancets, vitamin D, foot cream", ar: "شرائط وإبر وخز وفيتامين د وكريم قدم" }, icon: "health", price: 149, repeats: "month", itemDiscount: 0, freeDelivery: true, reminder: true, active: 136 },
  { id: "family", name: { en: "Al Noor family membership", ar: "عضوية عائلة النور" }, short: { en: "Family membership", ar: "عضوية عائلية" }, about: { en: "2 check-ups a year + 15% pharmacy", ar: "فحصين بالسنة + خصم 15% بالصيدلية" }, icon: "people", price: 1200, repeats: "year", itemDiscount: 15, freeDelivery: false, reminder: true, active: 64 },
]
/** Subscribers list tabs (design figures; this session's changes move them). */
export const SUBSCRIBERS = { all: 612, renewWeek: 96, failed: 3, paused: 11 }

export type SubStatus = "active" | "paused" | "paymentFailed" | "ended"
export type EndReason = "asked" | "moved" | "doctor" | "failing" | "other"
export type Refill = { date: string; how: "delivered" | "pickedUp"; order: string; amount: number; afterInsurer?: boolean; branch?: BranchId }
export type Subscription = {
  id: string
  customerId: string
  planId: string
  /** "3 medicines" / "4 people" line. */
  detail: Bi
  /** Items of the next refill (prescription medicines or the box contents). */
  items: { productId?: string; name?: Bi; dose?: Bi }[]
  /** Prescription the refills come from, and how many refills are left on it. */
  rx?: { id: string; refillsLeft: number; doctor: Bi }
  next: string
  how: "delivery" | "pickup" | "none"
  pickupBranch?: BranchId
  status: SubStatus
  pausedTill?: string
  since: string
  refills: number
  eachMonth: number
  afterInsurer?: Bi
  paysWith: Bi
  history: Refill[]
  /** v12.3: ended subscriptions are kept (never deleted); refills stay on the patient's record. */
  endReason?: EndReason
  endedAt?: string
  /** v12.3: plan changes, newest first. */
  planChanges?: { from: string; to: string; on: string }[]
}
export const SUBSCRIPTIONS: Subscription[] = [
  {
    id: "sub-fahad",
    customerId: "fahad",
    planId: "monthly",
    detail: { en: "3 medicines", ar: "3 أدوية" },
    items: [
      { productId: "amlodipine-5", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" } },
      { productId: "aspirin-81", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" } },
      { productId: "atorvastatin-20", dose: { en: "1 tab at night · 30 days", ar: "حبة بالليل · 30 يوم" } },
    ],
    rx: { id: "RX-2611-0844", refillsLeft: 2, doctor: { en: "Dr. Khaled", ar: "د. خالد" } },
    next: "2026-12-02",
    how: "delivery",
    status: "active",
    since: "2026-03",
    refills: 9,
    eachMonth: 52.4,
    afterInsurer: BUPA,
    paysWith: { en: "mada ·· 4417", ar: "مدى ·· 4417" },
    history: [
      { date: "2026-11-02", how: "delivered", order: "SO-2611-0031", amount: 52.4, afterInsurer: true },
      { date: "2026-10-02", how: "delivered", order: "SO-2610-0027", amount: 52.4, afterInsurer: true },
      { date: "2026-09-02", how: "pickedUp", order: "SO-2609-0019", amount: 52.4, branch: "olaya" },
    ],
  },
  {
    id: "sub-huda",
    customerId: "huda",
    planId: "diabetes",
    detail: { en: "Diabetes care box", ar: "صندوق رعاية السكري" },
    items: [
      { productId: "glucose-strips-50", dose: { en: "2 boxes", ar: "علبتين" } },
      { productId: "lancets-100", dose: { en: "2 boxes", ar: "علبتين" } },
      { productId: "vitamin-d3-50000", dose: { en: "1 box", ar: "علبة وحدة" } },
      { name: { en: "Foot cream · 100 ml", ar: "كريم قدم · 100 مل" }, dose: { en: "1 tube", ar: "أنبوب واحد" } },
    ],
    next: "2026-11-25",
    how: "delivery",
    status: "paymentFailed",
    since: "2026-06",
    refills: 5,
    eachMonth: 149,
    paysWith: { en: "Card ·· 0921 · expired", ar: "بطاقة ·· 0921 · منتهية" },
    history: [
      { date: "2026-10-25", how: "delivered", order: "SO-2610-0301", amount: 149 },
      { date: "2026-09-25", how: "delivered", order: "SO-2609-0287", amount: 149 },
    ],
  },
  {
    id: "sub-abdulaziz",
    customerId: "abdulaziz",
    planId: "monthly",
    detail: { en: "2 medicines", ar: "دوائين" },
    items: [
      { productId: "amlodipine-5", dose: { en: "1 tab daily · 30 days", ar: "حبة يومياً · 30 يوم" } },
      { productId: "atorvastatin-20", dose: { en: "1 tab at night · 30 days", ar: "حبة بالليل · 30 يوم" } },
    ],
    rx: { id: "RX-2608-0412", refillsLeft: 0, doctor: { en: "Dr. Sami", ar: "د. سامي" } },
    next: "2026-11-28",
    how: "pickup",
    pickupBranch: "malaz",
    status: "active",
    since: "2026-08",
    refills: 3,
    eachMonth: 23.15,
    afterInsurer: BUPA,
    paysWith: { en: "mada ·· 2290", ar: "مدى ·· 2290" },
    history: [
      { date: "2026-10-28", how: "pickedUp", order: "SO-2610-0355", amount: 23.15, afterInsurer: true, branch: "malaz" },
      { date: "2026-09-28", how: "pickedUp", order: "SO-2609-0318", amount: 23.15, afterInsurer: true, branch: "malaz" },
    ],
  },
  {
    id: "sub-mutairi",
    customerId: "mutairi",
    planId: "family",
    detail: { en: "4 people", ar: "4 أشخاص" },
    items: [],
    next: "2027-03-14",
    how: "none",
    status: "active",
    since: "2026-03",
    refills: 1,
    eachMonth: 1200,
    paysWith: { en: "Visa ·· 8810", ar: "فيزا ·· 8810" },
    history: [{ date: "2026-03-14", how: "pickedUp", order: "SO-2603-0102", amount: 1200, branch: "olaya" }],
  },
  {
    id: "sub-sara",
    customerId: "sara",
    planId: "monthly",
    detail: { en: "1 medicine", ar: "دواء واحد" },
    items: [{ productId: "vitamin-d3-50000", dose: { en: "1 cap a week", ar: "كبسولة بالأسبوع" } }],
    next: "2027-01-01",
    how: "delivery",
    status: "paused",
    pausedTill: "2027-01-01",
    since: "2026-05",
    refills: 6,
    eachMonth: 35.1,
    paysWith: { en: "mada ·· 1187", ar: "مدى ·· 1187" },
    history: [{ date: "2026-10-01", how: "delivered", order: "SO-2610-0004", amount: 35.1 }],
  },
]

/* ------------------------------------------------------------------ business accounts */

export type PriceItem = { id: string; name: Bi; list: number; theirs: number }
export type Contact = { name: string; nameAr: string; initials: string; role: Bi; kind: "orders" | "finance" }
/** draft · waiting (sent: "Waiting for them") · approval (a line under the price list waits for a discount OK) · accepted · declined · expired · cancelled. */
export type QuoteStatus = "draft" | "waiting" | "approval" | "accepted" | "declined" | "expired" | "cancelled"
export type QuoteUnit = "each" | "person" | "day" | "visit"
/** v12.4 quote line: from the catalogue (their price list, a service or a Stock product) or a custom line. */
export type QuoteLine = {
  kind: "catalogue" | "custom"
  /** Catalogue ref: price-list item id, service id or Stock product id. */
  ref?: string
  name: Bi
  unit?: QuoteUnit
  qty: number
  unitPrice: number
  /** Their price-list price (when the item is on their list) and the list price, for the "Their price … · list …" line. */
  theirs?: number
  list?: number
  vat: boolean
}
export type Quote = {
  id: string
  title: Bi
  total: number
  sent: string
  status: QuoteStatus
  validDays?: number
  lines?: QuoteLine[]
  extra?: { type: "pct" | "amount"; value: number }
  notes?: string
  version?: number
  cancelReason?: string
  /** The discount request a quote waits on (Treasury › Requests). */
  requestId?: string
}
export type Account = {
  id: string
  name: Bi
  short: Bi
  about: Bi
  cr: string
  vat: string
  priceList: Bi
  /** "17% under list on average". */
  underList: number
  creditLimit: number
  balance: number
  /** Days the oldest unpaid invoice is late (0 = none). */
  lateDays: number
  payDays: number
  payBy: Bi
  contractUntil: string
  contacts: Contact[]
  prices: PriceItem[]
  quotes: Quote[]
  /** Earlier orders (before this demo's order list). */
  history?: { id: string; title: Bi; total: number; date: string; status: OrderStatus }[]
  /** v12.4: inactive = no new quotes or orders; statements and collections continue. */
  status?: "active" | "inactive"
  /** Customer since (YYYY-MM). */
  since?: string
}
const NAJD_PRICES: PriceItem[] = [
  { id: "kit", name: { en: "First-aid kit · workplace", ar: "شنطة إسعافات · مكاتب" }, list: 145, theirs: 120 },
  { id: "flu", name: { en: "Flu vaccine · per person", ar: "لقاح الإنفلونزا · للشخص" }, list: 95, theirs: 70 },
  { id: "checkup", name: { en: "Annual check-up package", ar: "باقة الفحص السنوي" }, list: 450, theirs: 360 },
]
const BANK: Bi = { en: "by bank transfer", ar: "تحويل بنكي" }
export const ACCOUNTS: Account[] = [
  {
    id: "najd",
    since: "2024-01",
    name: { en: "Najd Logistics Co.", ar: "شركة نجد للخدمات اللوجستية" },
    short: { en: "Najd Logistics", ar: "نجد" },
    about: { en: "Staff wellness · 1,400 staff", ar: "صحة الموظفين · 1,400 موظف" },
    cr: "1010998877",
    vat: "300445566700003",
    priceList: { en: "Najd 2026", ar: "نجد 2026" },
    underList: 17,
    creditLimit: 50000,
    balance: 18400,
    lateDays: 0,
    payDays: 30,
    payBy: BANK,
    contractUntil: "2027-12",
    contacts: [
      { name: "Mansour Al-Anazi", nameAr: "منصور العنزي", initials: "MA", role: { en: "HR · orders", ar: "الموارد البشرية · الطلبات" }, kind: "orders" },
      { name: "Lina Khalil", nameAr: "لينا خليل", initials: "LK", role: { en: "Finance · invoices", ar: "المالية · الفواتير" }, kind: "finance" },
    ],
    prices: NAJD_PRICES,
    quotes: [
      {
        id: "QT-2611-007",
        title: { en: "Flu vaccines for 600 staff", ar: "لقاح إنفلونزا لـ600 موظف" },
        total: 42000,
        sent: "2026-11-20",
        status: "waiting",
        validDays: 30,
        // The design lists this sent quote at SAR 42,000 = 600 × 70.00, so its line is stored without VAT to keep that total.
        lines: [{ kind: "catalogue", ref: "flu", name: { en: "Flu vaccine · per person", ar: "لقاح الإنفلونزا · للشخص" }, qty: 600, unitPrice: 70, theirs: 70, list: 95, vat: false }],
        version: 1,
      },
    ],
    history: [{ id: "SO-2610-0388", title: { en: "Annual check-ups · 80 staff", ar: "الفحص السنوي · 80 موظف" }, total: 28800, date: "2026-10-14", status: "paid" }],
  },
  {
    id: "school",
    since: "2023-09",
    name: { en: "Riyadh International School", ar: "مدرسة الرياض العالمية" },
    short: { en: "Riyadh International School", ar: "مدرسة الرياض العالمية" },
    about: { en: "First-aid and nurse room", ar: "الإسعافات وغرفة الممرضة" },
    cr: "1010554210",
    vat: "310228841900003",
    priceList: { en: "Schools 2026", ar: "المدارس 2026" },
    underList: 12,
    creditLimit: 15000,
    balance: 2120,
    lateDays: 0,
    payDays: 30,
    payBy: BANK,
    contractUntil: "2027-06",
    contacts: [
      { name: "Hessa Al-Rashid", nameAr: "حصة الراشد", initials: "HR", role: { en: "School nurse · orders", ar: "ممرضة المدرسة · الطلبات" }, kind: "orders" },
      { name: "Omar Fathi", nameAr: "عمر فتحي", initials: "OF", role: { en: "Accounts · invoices", ar: "الحسابات · الفواتير" }, kind: "finance" },
    ],
    prices: [
      { id: "kit", name: { en: "First-aid kit · workplace", ar: "شنطة إسعافات · مكاتب" }, list: 145, theirs: 128 },
      { id: "flu", name: { en: "Flu vaccine · per person", ar: "لقاح الإنفلونزا · للشخص" }, list: 95, theirs: 84 },
    ],
    quotes: [{ id: "QT-2611-005", title: { en: "Flu vaccines for 220 students", ar: "لقاح إنفلونزا لـ220 طالب" }, total: 18480, sent: "2026-11-12", status: "waiting" }],
  },
  {
    id: "waha",
    since: "2024-05",
    name: { en: "Al Waha Hotels", ar: "فنادق الواحة" },
    short: { en: "Al Waha Hotels", ar: "فنادق الواحة" },
    about: { en: "Guest clinic supplies", ar: "مستلزمات عيادة النزلاء" },
    cr: "1010773302",
    vat: "300991204500003",
    priceList: { en: "Corporate 2026", ar: "الشركات 2026" },
    underList: 10,
    creditLimit: 20000,
    balance: 6200,
    lateDays: 18,
    payDays: 30,
    payBy: BANK,
    contractUntil: "2027-03",
    contacts: [
      { name: "Yasser Bukhari", nameAr: "ياسر بخاري", initials: "YB", role: { en: "Housekeeping · orders", ar: "التدبير الفندقي · الطلبات" }, kind: "orders" },
      { name: "Rana Saeed", nameAr: "رنا سعيد", initials: "RS", role: { en: "Finance · invoices", ar: "المالية · الفواتير" }, kind: "finance" },
    ],
    prices: [
      { id: "kit", name: { en: "First-aid kit · workplace", ar: "شنطة إسعافات · مكاتب" }, list: 145, theirs: 130 },
      { id: "gloves", name: { en: "Nitrile gloves · 100", ar: "قفازات نتريل · 100" }, list: 24, theirs: 20 },
    ],
    quotes: [],
  },
  {
    id: "saha",
    since: "2023-03",
    name: { en: "Saha Home Care", ar: "صحة للرعاية المنزلية" },
    short: { en: "Saha Home Care", ar: "صحة للرعاية المنزلية" },
    about: { en: "Nursing supplies · resells", ar: "مستلزمات تمريض · يعيد البيع" },
    cr: "1010661145",
    vat: "302114578900003",
    priceList: { en: "Resellers 2026", ar: "الموزعين 2026" },
    underList: 22,
    creditLimit: 80000,
    balance: 61300,
    lateDays: 0,
    payDays: 60,
    payBy: BANK,
    contractUntil: "2027-09",
    contacts: [
      { name: "Faisal Al-Harthi", nameAr: "فيصل الحارثي", initials: "FH", role: { en: "Purchasing · orders", ar: "المشتريات · الطلبات" }, kind: "orders" },
      { name: "Noha Adel", nameAr: "نهى عادل", initials: "NA", role: { en: "Finance · invoices", ar: "المالية · الفواتير" }, kind: "finance" },
    ],
    prices: [
      { id: "gloves", name: { en: "Nitrile gloves · 100", ar: "قفازات نتريل · 100" }, list: 24, theirs: 18.5 },
      { id: "strips", name: { en: "Glucose strips · 50", ar: "شرائط السكر · 50" }, list: 79, theirs: 62 },
    ],
    quotes: [{ id: "QT-2611-006", title: { en: "Wound-care supplies · Q1", ar: "مستلزمات العناية بالجروح · الربع الأول" }, total: 22800, sent: "2026-11-18", status: "waiting" }],
  },
]
/** Business accounts tiles (design figures for all 14 accounts; this session's changes move them). */
export const ACCOUNT_FIGURES = { accounts: 14, owed: 112640, overdue: 6200, overdueAccounts: 1, openQuotes: 3 }
/** An account near its limit: 75% of the credit limit used. */
export const NEAR_LIMIT = 0.75
export const PRICE_LISTS: Bi[] = [
  { en: "Corporate 2026", ar: "الشركات 2026" },
  { en: "Schools 2026", ar: "المدارس 2026" },
  { en: "Resellers 2026", ar: "الموزعين 2026" },
]
export const NEXT_QUOTE = 8
export const QUOTE_VALID_DAYS = 30
export const QUOTE_VALID_OPTIONS = [7, 14, 30, 60]
export const QUOTE_UNITS: QuoteUnit[] = ["each", "person", "day", "visit"]
export const VAT_RATE = 0.15
export const NURSES_FEE = 2000

/* ------------------------------------------------------------------ offers and loyalty */

export type OfferType = "secondHalf" | "percent" | "coupon" | "bundle"
export type OfferState = "running" | "scheduled" | "ended"
export type Offer = {
  id: string
  name: Bi
  /** Second line: scope · branches · channels · dates. */
  detail: Bi
  type: OfferType
  /** Categories it applies to (never prescription medicines). */
  scope: Category[]
  channels: "counter" | "online" | "both"
  from: string
  to?: string
  used: number | null
  state: OfferState
}
export const OFFERS: Offer[] = [
  {
    id: "sunscreen-2nd",
    name: { en: "2nd sunscreen half price", ar: "الواقي الثاني بنص السعر" },
    detail: { en: "Skin care · all branches · counter and online · Till 31 Dec", ar: "العناية بالبشرة · كل الفروع · الكاونتر وأونلاين · لين 31 ديسمبر" },
    type: "secondHalf",
    scope: ["skin"],
    channels: "both",
    from: "2026-11-01",
    to: "2026-12-31",
    used: 233,
    state: "running",
  },
  {
    id: "noor10",
    name: { en: "NOOR10 · 10% off the first app order", ar: "خصم 10% لأول طلب بالتطبيق · NOOR10" },
    detail: { en: "Coupon · online only · No end date", ar: "كوبون · أونلاين بس · بدون نهاية" },
    type: "coupon",
    scope: ["vitamins", "diabetes", "skin", "optical", "supplies"],
    channels: "online",
    from: "2026-01-01",
    used: 418,
    state: "running",
  },
  {
    id: "diabetes-week",
    name: { en: "Diabetes week bundle", ar: "باقة أسبوع السكري" },
    detail: { en: "Strips + lancets + meter, SAR 199 · Starts 1 Dec", ar: "شرائط + إبر + جهاز، 199 ر.س · يبدأ 1 ديسمبر" },
    type: "bundle",
    scope: ["diabetes"],
    channels: "both",
    from: "2026-12-01",
    to: "2026-12-07",
    used: null,
    state: "scheduled",
  },
  {
    id: "white-friday",
    name: { en: "White Friday 20%", ar: "الجمعة البيضاء 20%" },
    detail: { en: "Vitamins and skin care · Ended 28 Nov", ar: "الفيتامينات والعناية · انتهى 28 نوفمبر" },
    type: "percent",
    scope: ["vitamins", "skin"],
    channels: "both",
    from: "2026-11-20",
    to: "2026-11-24",
    used: 1906,
    state: "ended",
  },
]
export const LOYALTY = {
  /** Points earned per SAR the customer pays (never on insurance-paid amounts). */
  earnPerSar: 1,
  /** Points worth SAR 1. */
  pointsPerSar: 100,
  members: 9214,
  usedThisMonth: 1_200_000,
  tiers: [
    { id: "silver", share: 70, from: 0, perk: null },
    { id: "gold", share: 24, from: 4000, perk: "double" },
    { id: "platinum", share: 6, from: 10000, perk: "delivery" },
  ] as const,
}
export type Tier = (typeof LOYALTY.tiers)[number]["id"]

/* ------------------------------------------------------------------ overview */

export const OVERVIEW = {
  today: 24860,
  vsLastWeek: 9,
  receipts: 214,
  renewalsWeek: 96,
  renewalsFailed: 3,
  month: { total: 612480, vsLast: 9 },
  channels: [
    { id: "counter", amount: 341200, count: 8412 },
    { id: "online", amount: 118960, count: 1036 },
    { id: "business", amount: 96520, count: 14 },
    { id: "subscription", amount: 55800, count: 612 },
  ] as const,
  /** Last 14 days, SAR thousands (12–24 Nov; today comes from today's sales). Fridays 13 and 20 are quiet. */
  perDay: [18.2, 8.4, 22.1, 25.3, 21.0, 22.6, 24.1, 27.4, 9.6, 21.8, 23.9, 21.2, 28.3],
  top: [
    { productId: "glucose-strips-50", sold: 711, revenue: 56169 },
    { productId: "vitamin-d3-50000", sold: 962, revenue: 37518 },
    { productId: "lenses-monthly-6", sold: 248, revenue: 29760 },
    { productId: "amlodipine-5", sold: 1284, revenue: 23754 },
    { productId: "sunscreen-spf50", sold: 233, revenue: 20737 },
  ],
  lowAtHome: 12,
  oldestUnpacked: { h: 2, m: 10 },
}
