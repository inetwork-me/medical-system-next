import type { PatientSendEvent } from "@/lib/patient-send"
import { org } from "@/lib/org"
import type { Bi } from "@/lib/mock/bi"
import { clinicName } from "@/modules/clinics/data"
import { formatDate } from "@/i18n/dates"
import { PARTNER_ORGS, type PartnerOrg } from "@/lib/mock/partners"
import type { ContractTemplate as EngineTemplate, TemplateClause, TemplateVersion as EngineVersion } from "@/lib/contract-templates/engine"
import { OTHER_STAFF_CONTRACTS, STAFF_CLAUSES, STAFF_INSERTABLE, STAFF_TEMPLATES, staffContracts } from "./staff-data"
import type { StaffTerms } from "./staff-terms"

const bi = (en: string, ar: string): Bi => ({ en, ar })

/** v13.5.1 · A clause sentence around a stored ISO day, rendered on read through the document formatter (main calendar first, the other one after it when Settings asks), so it follows Settings › Calendar. */
const fromDay = (iso: string, en: (d: string) => string, ar: (d: string) => string): Bi => ({
  get en() {
    return en(formatDate(iso, "en", { withSecond: true }))
  },
  get ar() {
    return ar(formatDate(iso, "ar", { withSecond: true }))
  },
})

/*
 * Billing & contracts data (design v5.0, CODE_CHAT_BILLING.md §4). Sample records come from the Billing frames and the
 * "Billing widgets · components" sets. The module shares only core entities: patients (MRN / Patients ids), doctors
 * (Doctors keys) and lab orders (Labs order numbers). Everything else (invoices, payments, claims, insurers, documents,
 * contracts) lives here.
 *
 * Money is SAR as numbers (2 decimals). Times are local Riyadh wall-clock ISO strings without a zone.
 * Lists show the design's rows; the totals the design prints (214 invoices, 64 contracts, …) come from the
 * OTHER_* aggregates so counts and KPIs stay consistent while the rows change in the session.
 */

/* ------------------------------------------------------------------ clock */

/**
 * The demo clock. Sunday 22 Nov 2026: MedGulf's agreement (31 Dec 2026) "ends in 39 days", claims "updated 11:40",
 * the Overview compares "vs last Sunday".
 */
export const BILL_TODAY = "2026-11-22"
export const BILL_NOW = `${BILL_TODAY}T11:40`

/** Whole days from a to b (ISO dates or date-times). */
export function daysBetween(a: string, b: string = BILL_TODAY) {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
  return Math.round((d(b) - d(a)) / 86_400_000)
}

/* ------------------------------------------------------------------ the center */

/** The tax-invoice and contract letterhead (seller details reported to ZATCA). */
export const CENTER = {
  /** Name, short name, VAT and CR come from Settings › General (lib/org). */
  get name() {
    return org().name
  },
  get short() {
    return org().short
  },
  get vatNo() {
    return org().vat
  },
  get cr() {
    return org().cr
  },
  city: bi("Riyadh", "الرياض"),
  billingEmail: "billing@alnoor.sa",
  /** Contract letterhead (contract page, signed copies). */
  contractsEmail: "contracts@alnoor.sa",
  verifyUrl: "alnoor.sa/verify",
  refundDays: 14,
  /** The authorized signatory new contracts route to (center settings); the signed-in user when they are one. */
  signatory: "khaled" as const,
}

/* ------------------------------------------------------------------ VAT */

/**
 * VAT rules (ZATCA). 15% standard; exemptions / zero-rating are the finance team's configuration, never hard-coded
 * in screens: each invoice line stores the rate it was issued with, so changing the rules never edits an issued invoice.
 */
export type VatRule = { key: string; label: Bi; rate: number }
export const VAT_STANDARD = 0.15
export const VAT_RULES: VatRule[] = [
  { key: "standard", label: bi("Standard 15%", "قياسية 15%"), rate: VAT_STANDARD },
  { key: "citizen", label: bi("Saudi citizen · borne by the state", "مواطن سعودي · تتحملها الدولة"), rate: 0 },
  { key: "zero", label: bi("Zero-rated", "نسبة صفرية"), rate: 0 },
]
export const vatRuleOf = (key: string) => VAT_RULES.find((r) => r.key === key) ?? VAT_RULES[0]

/* ------------------------------------------------------------------ insurers */

export type InsurerStatus = "active" | "ending" | "awaitingSignature" | "ended"
export type InsurerClass = "VIP" | "A" | "B" | "C"

export type DocKind = "agreement" | "priceList" | "networkLetter" | "cchiCertificate" | "bankForm" | "licence" | "offerLetter" | "accreditation" | "other"
export type DocStatus = "valid" | "renew" | "expired" | "checking"

/** A kept paper (agreement, annex, certificate, licence …). Kept for the life of the agreement / contract with versions. */
export type BillDocument = {
  id: string
  kind: DocKind
  title: Bi
  file: string
  format: "PDF" | "XLSX" | "DOCX"
  pages?: number
  /** Extra fact after the format: "1,842 services", "IBAN ends 4471", "1.2 MB" … */
  detail?: Bi
  validTo?: string
  /** Stored status (uploads wait for a manager); "renew" also derives from validTo. */
  status: DocStatus
  uploadedBy?: string
  uploadedAt?: string
  signedVia?: { method: "nafath"; at: string }
  version: number
}

export type Contact = { role: Bi; name?: Bi; phone?: string; email?: string }

export type Insurer = {
  id: string
  initials: string
  name: Bi
  /** Short name in sentences ("Bupa pays · 80%", "Sent to Bupa through NPHIES"). */
  short: Bi
  agreementNo: string
  /** The provider agreement (Contracts) behind this partner. */
  contractNo?: string
  /** Stored state; "ending" / "ended" derive from validTo (insurerStatus). */
  signed: boolean
  validFrom?: string
  validTo?: string
  discountPct: number
  copay: { pct: number; capPerVisit?: number; classes: InsurerClass[] }
  /** Pre-authorization rule: amount threshold and/or service kinds. */
  preauthRule: { above?: number; imaging?: boolean; dental?: boolean }
  claimDeadlineDays: number
  paymentDays: number
  noticeDays: number
  classes: InsurerClass[]
  allBranches: boolean
  documents: BillDocument[]
  contacts: Contact[]
  /** Headline figures the design prints (claims system totals beyond the sample claims). */
  stats: {
    owed: number
    owedOverdueClaims: number
    claimsThisMonth: number
    claimsThisMonthAmount: number
    approvedPct?: number
    targetPct?: number
    paysInDays?: number
    /** Last 6 months (Jun → Nov), SAR thousands. */
    months: number[]
    split: { approved: number; part: number; rejected: number }
  }
  /** "Who paid this month" share (Overview), percent. */
  paidShare: number
  /** NPHIES payer id (stub). */
  nphiesId: string
}

const months = (a: number[]) => a

export const INSURERS: Insurer[] = [
  {
    id: "bupa",
    initials: "BU",
    name: bi("Bupa Arabia", "بوبا العربية"),
    short: bi("Bupa", "بوبا"),
    agreementNo: "BUP-2024-118",
    signed: true,
    validFrom: "2025-01-01",
    validTo: "2027-12-31",
    discountPct: 15,
    copay: { pct: 20, capPerVisit: 75, classes: ["B", "C"] },
    preauthRule: { above: 1000, imaging: true },
    claimDeadlineDays: 30,
    paymentDays: 45,
    noticeDays: 90,
    classes: ["VIP", "A", "B", "C"],
    allBranches: true,
    documents: [
      { id: "bupa-agr", kind: "agreement", title: bi("Signed provider agreement", "اتفاقية مقدم الخدمة الموقعة"), file: "BUP-2024-118.pdf", format: "PDF", pages: 24, status: "valid", signedVia: { method: "nafath", at: "2024-12-12" }, version: 1 },
      { id: "bupa-price", kind: "priceList", title: bi("Price list annex 2026", "ملحق قائمة الأسعار 2026"), file: "Bupa-price-list-2026.xlsx", format: "XLSX", detail: bi("1,842 services", "1,842 خدمة"), validTo: "2026-12-31", status: "valid", version: 3 },
      { id: "bupa-net", kind: "networkLetter", title: bi("Network inclusion letter", "خطاب الانضمام للشبكة"), file: "Bupa-network-letter.pdf", format: "PDF", pages: 2, status: "valid", version: 1 },
      { id: "bupa-cchi", kind: "cchiCertificate", title: bi("CCHI accreditation certificate", "شهادة اعتماد مجلس الضمان الصحي"), file: "CCHI-certificate.pdf", format: "PDF", validTo: "2027-06-30", status: "valid", version: 2 },
      { id: "bupa-bank", kind: "bankForm", title: bi("Bank details form", "نموذج بيانات البنك"), file: "Bupa-bank-form.pdf", format: "PDF", detail: bi("IBAN ends 4471", "الآيبان ينتهي بـ 4471"), status: "valid", version: 1 },
    ],
    contacts: [
      { role: bi("Provider relations", "علاقات مقدمي الخدمة"), name: bi("Nawaf Al-Harbi", "نواف الحربي"), phone: "+966 11 455 0120" },
      { role: bi("Claims desk", "قسم المطالبات"), email: "claims.providers@bupa.example" },
      { role: bi("Pre-authorization · 24/7", "الموافقات المسبقة · 24 ساعة"), phone: "800 244 0307" },
    ],
    stats: {
      owed: 84200,
      owedOverdueClaims: 18,
      claimsThisMonth: 412,
      claimsThisMonthAmount: 288400,
      approvedPct: 96,
      targetPct: 95,
      paysInDays: 38,
      months: months([245, 262, 250, 270, 280, 288]),
      split: { approved: 96, part: 3, rejected: 1 },
    },
    paidShare: 27,
    nphiesId: "NPHIES-INS-7001",
  },
  {
    id: "tawuniya",
    initials: "TW",
    name: bi("Tawuniya", "التعاونية"),
    short: bi("Tawuniya", "التعاونية"),
    agreementNo: "TAW-2023-342",
    signed: true,
    validFrom: "2023-07-01",
    validTo: "2027-06-30",
    discountPct: 12,
    copay: { pct: 10, classes: ["A", "B", "C"] },
    preauthRule: { above: 1500, imaging: true },
    claimDeadlineDays: 30,
    paymentDays: 60,
    noticeDays: 90,
    classes: ["VIP", "A", "B", "C"],
    allBranches: true,
    documents: [],
    contacts: [],
    stats: { owed: 41600, owedOverdueClaims: 0, claimsThisMonth: 0, claimsThisMonthAmount: 0, approvedPct: 93, months: months([0, 0, 0, 0, 0, 0]), split: { approved: 93, part: 0, rejected: 0 } },
    paidShare: 16,
    nphiesId: "NPHIES-INS-7002",
  },
  {
    id: "medgulf",
    initials: "MG",
    name: bi("MedGulf", "ميدغلف"),
    short: bi("MedGulf", "ميدغلف"),
    agreementNo: "MDG-2022-077",
    contractNo: "CTR-25-118",
    signed: true,
    validFrom: "2025-01-01",
    validTo: "2026-12-31",
    discountPct: 10,
    copay: { pct: 10, classes: ["A", "B", "C"] },
    preauthRule: { above: 1000, imaging: true },
    claimDeadlineDays: 30,
    paymentDays: 60,
    noticeDays: 60,
    classes: ["A", "B", "C"],
    allBranches: true,
    documents: [],
    contacts: [],
    stats: { owed: 22950, owedOverdueClaims: 0, claimsThisMonth: 0, claimsThisMonthAmount: 0, approvedPct: 88, months: months([0, 0, 0, 0, 0, 0]), split: { approved: 88, part: 0, rejected: 0 } },
    paidShare: 9,
    nphiesId: "NPHIES-INS-7003",
  },
  {
    id: "alrajhi",
    initials: "RT",
    name: bi("Al Rajhi Takaful", "تكافل الراجحي"),
    short: bi("Al Rajhi", "الراجحي"),
    agreementNo: "ART-2025-019",
    signed: true,
    validFrom: "2025-04-01",
    validTo: "2027-03-31",
    discountPct: 12,
    copay: { pct: 10, capPerVisit: 75, classes: ["A", "B", "C"] },
    preauthRule: { above: 1000, imaging: true },
    claimDeadlineDays: 30,
    paymentDays: 45,
    noticeDays: 60,
    classes: ["A", "B", "C"],
    allBranches: true,
    documents: [],
    contacts: [],
    stats: { owed: 13400, owedOverdueClaims: 0, claimsThisMonth: 0, claimsThisMonthAmount: 0, approvedPct: 91, months: months([0, 0, 0, 0, 0, 0]), split: { approved: 91, part: 0, rejected: 0 } },
    paidShare: 6,
    nphiesId: "NPHIES-INS-7004",
  },
  {
    id: "malath",
    initials: "ML",
    name: bi("Malath", "ملاذ"),
    short: bi("Malath", "ملاذ"),
    agreementNo: "MLT-2026-004",
    contractNo: "CTR-26-029",
    signed: false,
    validFrom: "2027-01-01",
    validTo: "2028-12-31",
    discountPct: 10,
    copay: { pct: 10, classes: ["A", "B", "C"] },
    preauthRule: { above: 1000, imaging: true },
    claimDeadlineDays: 30,
    paymentDays: 45,
    noticeDays: 60,
    classes: ["A", "B", "C"],
    allBranches: true,
    documents: [],
    contacts: [],
    stats: { owed: 0, owedOverdueClaims: 0, claimsThisMonth: 0, claimsThisMonthAmount: 0, months: months([0, 0, 0, 0, 0, 0]), split: { approved: 0, part: 0, rejected: 0 } },
    paidShare: 0,
    nphiesId: "NPHIES-INS-7005",
  },
]

export const insurerOf = (id: string) => INSURERS.find((i) => i.id === id)

/** "Ending" shows from 60 days before validTo (brief §4). */
export const ENDING_DAYS = 60
/** A contract is "ending" when it runs out within this many days (Overview · Contracts: "Ending in 90 days"). */
export const CONTRACT_ENDING_DAYS = 90

/* ------------------------------------------------------------------ patients (core entity refs) */

export type BillPatient = {
  initials: string
  name: Bi
  mrn: string
  /** Patients module id, when the design's patient exists there. */
  patientId?: string
  /** SMS receipts go here (guardian for children). */
  mobile?: string
  mobileOwner?: Bi
  /** Receipts / invoices go to the guardian (children). */
  guardian?: boolean
  /** Email on file (the guardian's for children): invoices go by email first when there is one (v15.4). */
  email?: string
  /** For sentences about the patient ("He paid in cash", "his new share"). */
  sex?: "m" | "f"
  /**
   * From the patient's file: who pays and the VAT rule (New invoice fills "Who pays" from it). Insurance carries the
   * insurer, the member's class and the policy no.; company carries the company account.
   */
  file?: { payer: "insurance" | "cash" | "company"; insurer?: string; class?: InsurerClass; policyNo?: string; company?: string; vat?: string }
}

const pt = (initials: string, en: string, ar: string, mrn: string, extra: Partial<BillPatient> = {}): BillPatient => ({ initials, name: bi(en, ar), mrn, ...extra })

export const PATIENTS = {
  shammari: pt("AS", "Abdullah Al-Shammari", "عبدالله الشمري", "MRN-15530", { mobile: "+966 55 218 4410", mobileOwner: bi("father", "الأب"), guardian: true, email: "f.alshammari@example.com", sex: "m", file: { payer: "insurance", insurer: "bupa", class: "B", policyNo: "BUP-4410-7731", vat: "standard" } }),
  haddad: pt("LH", "Lina Haddad", "لينا حداد", "MRN-19022", { patientId: "004857", mobile: "+966 50 771 2045", sex: "f", file: { payer: "insurance", insurer: "tawuniya", class: "A", policyNo: "TAW-2045-0193", vat: "citizen" } }),
  harbi: pt("OH", "Omar Al-Harbi", "عمر الحربي", "MRN-22310", { mobile: "+966 54 120 9931", mobileOwner: bi("mother", "الأم"), guardian: true, sex: "m", file: { payer: "cash", vat: "citizen" } }),
  ahmed: pt("SA", "Sara Ahmed", "سارة أحمد", "MRN-23118", { patientId: "004812", mobile: "+966 53 640 1187", email: "sara.ahmed@example.com", sex: "f", file: { payer: "insurance", insurer: "medgulf", class: "B", policyNo: "MGF-1187-5520", vat: "standard" } }),
  qahtani: pt("MQ", "Mona Al-Qahtani", "منى القحطاني", "MRN-14402", { mobile: "+966 56 902 3318", email: "mona.qahtani@example.com", sex: "f", file: { payer: "cash", vat: "citizen" } }),
  dosari: pt("FD", "Fahad Al-Dosari", "فهد الدوسري", "MRN-17654", { patientId: "004891", mobile: "+966 55 404 7712", mobileOwner: bi("father", "الأب"), guardian: true, sex: "m", file: { payer: "insurance", insurer: "bupa", class: "B", policyNo: "BUP-7712-0418", vat: "standard" } }),
  mutairi: pt("RM", "Reem Al-Mutairi", "ريم المطيري", "MRN-23001", { mobile: "+966 50 318 6604", mobileOwner: bi("mother", "الأم"), guardian: true, sex: "f", file: { payer: "insurance", insurer: "alrajhi", class: "A", policyNo: "ART-7781-2290", vat: "standard" } }),
  amri: pt("YA", "Yousef Al-Amri", "يوسف العمري", "MRN-20418", { mobile: "+966 59 233 0871", mobileOwner: bi("father", "الأب"), guardian: true, file: { payer: "cash", vat: "citizen" } }),
  subaie: pt("KS", "Khalid Al-Subaie", "خالد السبيعي", "MRN-18840", { mobile: "+966 50 552 1490", file: { payer: "company", company: "sec", vat: "citizen" } }),
  shehri: pt("HS", "Huda Al-Shehri", "هدى الشهري", "MRN-21907", { mobile: "+966 55 781 6620", sex: "f", file: { payer: "cash", vat: "citizen" } }),
} satisfies Record<string, BillPatient>

export type PatientKey = keyof typeof PATIENTS

/**
 * The center's users who act in Billing (the users table once the backend exists). `email` links a record to the
 * signed-in session; `signatory` marks the authorized signatories (CEO / medical director) — the only users who sign
 * for the center. National IDs are stored in full for Nafath and only ever shown masked.
 */
export type BillUser = {
  id: string
  email?: string
  initials: string
  name: Bi
  /** Job title, shown as the signer's role ("CEO", "Medical director"). */
  role: Bi
  /** The team they work in, where a line names it ("Prepared by Abeer Al-Sulami · finance"). */
  team?: Bi
  nationalId: string
  mobile: string
  signatory: boolean
  /** Arabic verb agreement ("طلبته" / "طلبه", "توافق" / "يوافق"). */
  female?: boolean
}

export const BILL_USERS = {
  nora: { id: "u-nora", email: "nora.f@clinic.sa", initials: "NF", name: bi("Nora Al-Fahad", "نورة الفهد"), role: bi("HR", "الموارد البشرية"), team: bi("HR", "الموارد البشرية"), nationalId: "1066102338", mobile: "+966 55 410 2338", signatory: false, female: true },
  faisal: { id: "u-faisal", email: "faisal.q@clinic.sa", initials: "FQ", name: bi("Faisal Al-Qahtani", "فيصل القحطاني"), role: bi("CEO", "الرئيس التنفيذي"), nationalId: "1029384482", mobile: "+966 50 100 2482", signatory: true, female: false },
  // Finance manager: approves refunds over REFUND_APPROVAL_LIMIT (Needs attention · Refund to approve).
  abeer: { id: "u-abeer", email: "abeer.s@clinic.sa", initials: "AS", name: bi("Abeer Al-Sulami", "عبير السلمي"), role: bi("Finance manager", "المدير المالي"), team: bi("finance", "المالية"), nationalId: "1052907714", mobile: "+966 55 902 1146", signatory: false, female: true },
  khaled: { id: "u-khaled", email: "khaled.m@clinic.sa", initials: "KM", name: bi("Dr. Khaled Mansour", "د. خالد منصور"), role: bi("Medical director", "المدير الطبي"), nationalId: "1031457726", mobile: "+966 55 123 4287", signatory: true, female: false },
} satisfies Record<string, BillUser>
export type BillUserKey = keyof typeof BILL_USERS

export const userById = (id: string | undefined): BillUser | undefined => Object.values(BILL_USERS).find((u) => u.id === id)

/* ------------------------------------------------------------------ invoices */

export type InvoiceStatus = "unpaid" | "part" | "paid" | "refunded"
export type PayMethod = "cash" | "mada" | "card" | "applepay" | "transfer"
export type ZatcaStatus = "pending" | "reported" | "cleared" | "failed"

export type InvoiceLine = {
  serviceCode: string
  item: Bi
  qty: number
  /** Unit price before VAT. */
  price: number
  /** The rate the line was issued with (from VAT_RULES). */
  vatRate: number
  vatRule: string
  /** Where the line came from: the visit's consultation, a lab order, a procedure. */
  source?: { kind: "consult" | "lab" | "procedure"; ref?: string }
}

export type Payment = {
  invoiceNo: string
  amount: number
  method: PayMethod
  terminal?: string
  approvalCode?: string
  by: string
  byName: Bi
  at: string
  smsReceipt?: boolean
  /** Card payments: the card's last 4 digits (a refund goes back to it: "mada card ending in 4410"). */
  last4?: string
}

export type ZatcaRecord = {
  uuid: string
  hash: string
  /** TLV base64 QR payload (seller, VAT no., time, total, VAT). */
  qr: string
  reportedAt?: string
  status: ZatcaStatus
  /** simplified (B2C, reported) or standard (B2B / insurer, cleared). */
  type: "simplified" | "standard"
}

/**
 * Invoice history. The design's events carry their text; events recorded in the session carry their facts
 * (amount, method, who) and are worded in the reader's language.
 */
export type InvoiceEvent = {
  at: string
  kind: "paid" | "issued" | "claimSent" | "sent" | "refunded" | "credited"
  text?: Bi
  paid?: { amount: number; method: PayMethod; byName: Bi }
  /** v15.4: the channel used (SMS · WhatsApp · Email · Printed + the Nabdi app) and its history line. */
  sent?: { to: "guardian" | "patient"; send?: PatientSendEvent; note?: Bi }
  credited?: { cn: string; total: number; byName: Bi }
}

export type Invoice = {
  no: string
  issuedAt: string
  patient: PatientKey
  visitId: string
  visitAt: string
  clinic: Bi
  doctor: string
  /** "cash" or an insurer id. */
  payer: "cash" | string
  class?: InsurerClass
  lines: InvoiceLine[]
  /**
   * The patient's co-pay as issued, from the insurer agreement (percentage, and the per-visit cap when the member's class
   * has one — Bupa: 20%, up to SAR 75 a visit for classes B and C). An issued invoice keeps it even if the agreement
   * changes. Cash invoices: the patient pays everything.
   */
  copay: { pct: number; cap?: number }
  payments: Payment[]
  zatca: ZatcaRecord
  claimNo?: string
  /**
   * Credit notes issued against it. The invoice's own lines and totals never change: each credit note is a separate
   * ZATCA document (type 381) that reverses some lines; this list only links them and keeps what they took off.
   */
  credits?: InvoiceCredit[]
  events: InvoiceEvent[]
  /** New invoice (by hand): the note printed on the invoice, and the company that pays (payer "company"). */
  note?: Bi
  manual?: boolean
  company?: string
}

/** A credit note as the invoice sees it: which lines it reversed, the amount with VAT, and the patient's refund. */
/** A credit note on the invoice: `refund` is money actually paid back (a refund waiting for approval counts 0). */
export type InvoiceCredit = {
  cn: string
  lines: number[]
  total: number
  refund: number
  /** A refund waiting for the finance manager: promised, not paid (a later credit note can't refund it again). */
  pending?: number
}

const line = (serviceCode: string, en: string, ar: string, price: number, vatRule = "standard", source?: InvoiceLine["source"]): InvoiceLine => ({
  serviceCode,
  item: bi(en, ar),
  qty: 1,
  price,
  vatRate: vatRuleOf(vatRule).rate,
  vatRule,
  source,
})

const zatca = (uuid: string, at: string, type: ZatcaRecord["type"] = "standard"): ZatcaRecord => ({
  uuid,
  hash: `sha256:${uuid.replace(/-/g, "").slice(0, 16)}`,
  qr: `AQ1BbCBOb29yIE1lZGljYWwgQ2VudGVyAg8zMDA1MTI0NTY3MDAwMDM=${uuid.slice(0, 8)}`,
  reportedAt: at,
  status: type === "standard" ? "cleared" : "reported",
  type,
})

const pay = (invoiceNo: string, amount: number, method: PayMethod, at: string, extra: Partial<Payment> = {}): Payment => ({
  invoiceNo,
  amount,
  method,
  at,
  by: "nora",
  byName: BILL_USERS.nora.name,
  ...extra,
})

// v15.2: clinic names come from the Clinics seed (the only clinic list); General practice is Family medicine.
const PEDS = clinicName("peds")
const GP = clinicName("fm")
const DERM = clinicName("derma")
const IM = clinicName("internal")
const DENT = clinicName("dental")
/** "Consultation · Pediatrics & newborns" / «كشفية · طب الأطفال وحديثي الولادة» */
const consult = (c: Bi) => bi(`Consultation · ${c.en}`, `كشفية · ${c.ar}`)

export const INVOICES: Invoice[] = [
  {
    no: "INV-2611-0241",
    issuedAt: "2026-11-19T10:58",
    patient: "shammari",
    visitId: "V-2611-01042",
    visitAt: "2026-11-19T09:40",
    clinic: PEDS,
    doctor: "zaki",
    payer: "bupa",
    class: "B",
    lines: [
      line("CONS-PED", consult(PEDS).en, consult(PEDS).ar, 300, "standard", { kind: "consult" }),
      line("LAB-HBA1C", "HbA1c", "HbA1c", 90, "standard", { kind: "lab", ref: "LAB-0142" }),
      line("LAB-KFT", "Kidney function", "وظائف الكلى", 95, "standard", { kind: "lab", ref: "LAB-0142" }),
      line("LAB-LYTES", "Electrolytes", "الأملاح", 80, "standard", { kind: "lab", ref: "LAB-0142" }),
      line("LAB-LIPID", "Lipid panel", "الدهون", 120, "standard", { kind: "lab", ref: "LAB-0142" }),
      line("LAB-UA", "Urinalysis", "تحليل البول", 40, "standard", { kind: "lab", ref: "LAB-0142" }),
    ],
    // v12.1 design (invoice page, invoices table, patient statement): 20% with no per-visit cap → patient SAR 166.75,
    // Bupa SAR 667.00; SAR 100 paid in cash, SAR 66.75 left.
    copay: { pct: 20 },
    payments: [pay("INV-2611-0241", 100, "cash", "2026-11-19T10:30")],
    zatca: { ...zatca("8f3c41d2-7b0e-4c55-9a1e-2f6d0b7ea21e", "2026-11-19T10:58"), status: "reported" },
    claimNo: "CLM-26-01842",
    events: [
      { at: "2026-11-19T10:30", kind: "paid", text: bi("SAR 100 paid in cash · Nora Al-Fahad", "انتدفع 100 ر.س كاش · نورة الفهد") },
      { at: "2026-11-19T10:58", kind: "issued", text: bi("Invoice issued and reported to ZATCA", "صدرت الفاتورة وانرفعت للهيئة") },
      { at: "2026-11-19T11:20", kind: "claimSent", text: bi("Claim sent to Bupa", "انرسلت المطالبة لبوبا") },
      { at: "2026-11-19T11:21", kind: "sent", text: bi("Invoice sent to the guardian by SMS", "انرسلت الفاتورة لولي الأمر برسالة") },
    ],
  },
  {
    no: "INV-2611-0240",
    issuedAt: "2026-11-19T10:12",
    patient: "haddad",
    visitId: "V-2611-01038",
    visitAt: "2026-11-19T09:20",
    clinic: GP,
    doctor: "odeh",
    payer: "tawuniya",
    class: "A",
    lines: [line("CONS-GP", consult(GP).en, consult(GP).ar, 250, "citizen", { kind: "consult" }), line("LAB-CBC", "Complete blood count", "صورة الدم الكاملة", 90, "citizen", { kind: "lab" }), line("LAB-TSH", "TSH", "TSH", 80, "citizen", { kind: "lab" })],
    copay: { pct: 10 },
    payments: [pay("INV-2611-0240", 42, "mada", "2026-11-19T10:14", { terminal: "POS-2", approvalCode: "551203" })],
    zatca: zatca("1b7e9c20-3d41-4f8a-8c2b-6e0f1a9d4c40", "2026-11-19T10:12"),
    claimNo: "CLM-26-01841",
    events: [],
  },
  {
    no: "INV-2611-0239",
    issuedAt: "2026-11-19T09:47",
    patient: "harbi",
    visitId: "V-2611-01031",
    visitAt: "2026-11-19T09:00",
    clinic: PEDS,
    doctor: "zaki",
    payer: "cash",
    lines: [line("CONS-PED", consult(PEDS).en, consult(PEDS).ar, 200, "standard", { kind: "consult" }), line("LAB-CBC", "Complete blood count", "صورة الدم الكاملة", 70, "standard", { kind: "lab" })],
    copay: { pct: 100 },
    payments: [],
    zatca: zatca("c4a0d1e8-92f3-4b6d-a7c1-5e2b8f3d0239", "2026-11-19T09:47", "simplified"),
    events: [],
  },
  {
    no: "INV-2611-0238",
    issuedAt: "2026-11-18T16:20",
    patient: "ahmed",
    visitId: "V-2611-00990",
    visitAt: "2026-11-18T15:30",
    clinic: DERM,
    doctor: "otaibi",
    payer: "medgulf",
    class: "B",
    lines: [line("CONS-DERM", consult(DERM).en, consult(DERM).ar, 300, "standard", { kind: "consult" }), line("PROC-CRYO", "Cryotherapy", "علاج بالتبريد", 200, "standard", { kind: "procedure" })],
    copay: { pct: 10 },
    payments: [pay("INV-2611-0238", 57.5, "card", "2026-11-18T16:22", { terminal: "POS-1", approvalCode: "309114" })],
    zatca: zatca("e7f21c09-6a4d-4e3b-91c8-0d5a2b6f0238", "2026-11-18T16:20"),
    claimNo: "CLM-26-01839",
    events: [],
  },
  {
    no: "INV-2611-0237",
    issuedAt: "2026-11-18T12:05",
    patient: "qahtani",
    visitId: "V-2611-00961",
    visitAt: "2026-11-18T11:30",
    clinic: IM,
    doctor: "mansour",
    payer: "cash",
    lines: [line("CONS-IM", consult(IM).en, consult(IM).ar, 240, "citizen", { kind: "consult" })],
    copay: { pct: 100 },
    payments: [pay("INV-2611-0237", 240, "cash", "2026-11-18T12:06")],
    zatca: zatca("5d9b3e7a-0c18-4f62-b4a9-7e1d2c3f0237", "2026-11-18T12:05", "simplified"),
    credits: [{ cn: "CN-2611-0011", lines: [0], total: 240, refund: 240 }],
    events: [],
  },
  {
    no: "INV-2611-0236",
    issuedAt: "2026-11-18T10:40",
    patient: "dosari",
    visitId: "V-2611-00948",
    visitAt: "2026-11-18T09:10",
    clinic: PEDS,
    doctor: "zaki",
    payer: "bupa",
    class: "B",
    lines: [line("LAB-IGE", "Allergy panel (IgE)", "تحليل الحساسية (IgE)", 1000, "standard", { kind: "lab" })],
    copay: { pct: 20, cap: 75 },
    payments: [pay("INV-2611-0236", 75, "mada", "2026-11-18T10:42", { terminal: "POS-2", approvalCode: "118270" })],
    zatca: zatca("a3c5e1f0-7d2b-4c98-8e61-9b0f4d2a0236", "2026-11-18T10:40"),
    claimNo: "CLM-26-01836",
    events: [],
  },
  {
    no: "INV-2611-0235",
    issuedAt: "2026-11-17T13:15",
    patient: "mutairi",
    visitId: "V-2611-00902",
    visitAt: "2026-11-17T12:30",
    clinic: PEDS,
    doctor: "saud",
    payer: "alrajhi",
    class: "A",
    lines: [line("CONS-PED", consult(PEDS).en, consult(PEDS).ar, 300, "standard", { kind: "consult" }), line("PROC-NEB", "Nebulizer session", "جلسة بخار", 300, "standard", { kind: "procedure" })],
    copay: { pct: 10 },
    payments: [],
    zatca: zatca("f0b8d2c6-4e1a-4a7f-b3d5-2c9e6a1f0235", "2026-11-17T13:15"),
    claimNo: "CLM-26-01835",
    events: [],
  },
  {
    no: "INV-2611-0234",
    issuedAt: "2026-11-17T11:02",
    patient: "amri",
    visitId: "V-2611-00889",
    visitAt: "2026-11-17T10:30",
    clinic: GP,
    doctor: "odeh",
    payer: "cash",
    lines: [line("CONS-GP", consult(GP).en, consult(GP).ar, 160, "citizen", { kind: "consult" })],
    copay: { pct: 100 },
    payments: [pay("INV-2611-0234", 160, "applepay", "2026-11-17T11:03", { terminal: "POS-1", approvalCode: "772415" })],
    zatca: zatca("2e6f9a1b-8c3d-4b70-a5e2-1d4c7b9e0234", "2026-11-17T11:02", "simplified"),
    events: [],
  },
  // Refund approval (v5.2): Huda paid SAR 1,380 by mada; the CBCT scan wasn't done (scanner down), so Nora issued
  // CN-2611-0013 for SAR 920 this morning. Over SAR 500, it waits for Abeer (finance manager).
  {
    no: "INV-2611-0229",
    issuedAt: "2026-11-18T09:15",
    patient: "shehri",
    visitId: "V-2611-00902",
    visitAt: "2026-11-18T08:30",
    clinic: DENT,
    doctor: "odeh",
    payer: "cash",
    lines: [
      line("CONS-DEN", consult(DENT).en, consult(DENT).ar, 460, "citizen", { kind: "consult" }),
      line("IMG-CBCT", "CBCT scan", "أشعة CBCT", 920, "citizen", { kind: "procedure" }),
    ],
    copay: { pct: 100 },
    payments: [pay("INV-2611-0229", 1380, "mada", "2026-11-18T09:16", { terminal: "POS-2", approvalCode: "604418", last4: "4410" })],
    zatca: zatca("7a4c1e90-2b6d-4f13-9e58-c0d3b1a80229", "2026-11-18T09:15", "simplified"),
    credits: [{ cn: "CN-2611-0013", lines: [1], total: 920, refund: 0, pending: 920 }],
    events: [],
  },
]

/* ------------------------------------------------------------------ new invoice (by hand) */

/**
 * The center's price list as New invoice searches it ("Add a service · search the price list by name or code"). Each
 * service carries its price before VAT; the VAT rule comes from the patient's file. Codes stay Latin.
 */
export type PriceItem = { code: string; item: Bi; price: number; kind: "consult" | "lab" | "procedure" }
export const PRICE_LIST: PriceItem[] = [
  { code: "CONS-DER", item: consult(DERM), price: 350, kind: "consult" },
  { code: "CONS-GP", item: consult(GP), price: 250, kind: "consult" },
  { code: "CONS-IM", item: consult(IM), price: 240, kind: "consult" },
  { code: "CONS-PED", item: consult(PEDS), price: 300, kind: "consult" },
  { code: "CONS-DEN", item: consult(DENT), price: 460, kind: "consult" },
  { code: "PROC-BX", item: bi("Skin biopsy", "خزعة جلد"), price: 450, kind: "procedure" },
  { code: "LAB-HIS", item: bi("Histopathology", "فحص الأنسجة"), price: 280, kind: "lab" },
  { code: "PROC-CRY", item: bi("Cryotherapy · per lesion", "علاج بالتبريد · لكل آفة"), price: 220, kind: "procedure" },
  { code: "PROC-NEB", item: bi("Nebulizer session", "جلسة بخار"), price: 300, kind: "procedure" },
  { code: "PROC-DRS", item: bi("Wound dressing", "غيار جرح"), price: 120, kind: "procedure" },
  { code: "IMG-CBCT", item: bi("CBCT scan", "أشعة CBCT"), price: 920, kind: "procedure" },
  { code: "LAB-CBC", item: bi("Complete blood count", "صورة الدم الكاملة"), price: 90, kind: "lab" },
  { code: "LAB-TSH", item: bi("TSH", "TSH"), price: 80, kind: "lab" },
  { code: "LAB-VITD", item: bi("Vitamin D", "فيتامين د"), price: 160, kind: "lab" },
  { code: "LAB-IGE", item: bi("Allergy panel (IgE)", "تحليل الحساسية (IgE)"), price: 1000, kind: "lab" },
]

/** Company accounts that pay for their people (payer "Company" on New invoice). */
export const COMPANY_ACCOUNTS: { id: string; name: Bi }[] = [
  { id: "sec", name: bi("Saudi Electricity Company", "الشركة السعودية للكهرباء") },
  { id: "almarai", name: bi("Almarai", "المراعي") },
]

/**
 * Visits with nothing billed yet (New invoice · Visit). The doctor is named on the visit: Dr. Hala Nasser isn't in the
 * Doctors roster of this branch (a visiting consultant).
 */
export type OpenVisit = { id: string; patient: PatientKey; at: string; clinic: Bi; doctor: string; doctorName: Bi }
export const OPEN_VISITS: OpenVisit[] = [
  { id: "V-2611-01012", patient: "mutairi", at: "2026-11-17T16:10", clinic: DERM, doctor: "hnasser", doctorName: bi("Dr. Hala Nasser", "د. هالة ناصر") },
  { id: "V-2611-01047", patient: "subaie", at: "2026-11-19T10:30", clinic: GP, doctor: "odeh", doctorName: bi("Dr. Sami Odeh", "د. سامي عودة") },
]

/* ------------------------------------------------------------------ credit notes */

/**
 * Credit notes (brief §4): an issued invoice is never edited. A credit note (ZATCA type 381) references the invoice,
 * lists the credited lines with VAT, gets its own CN-YYMM-NNNN number and is reported to ZATCA. The credit is split by
 * the invoice's co-pay rule; the insurer's part goes to NPHIES as a claim adjustment, and the patient gets back what
 * they paid above their new share. Every credit note keeps who issued it and why.
 */
export type CreditReason = "testsNotDone" | "notGiven" | "billedTwice" | "wrongPrice" | "other"
export const CREDIT_REASONS: CreditReason[] = ["testsNotDone", "notGiven", "billedTwice", "wrongPrice", "other"]

/** card: back to the card they paid with, through the terminal; visitCredit: kept as credit for the next visit. */
export type RefundMethod = "card" | "cash" | "transfer" | "visitCredit"

/**
 * Refunds above this (SAR) need the finance manager's approval: the credit note is issued right away, the money waits.
 * One setting for the whole module (configurable per center once settings exist).
 */
export const REFUND_APPROVAL_LIMIT = 500
/** Who approves refunds over the limit (the finance manager). */
export const REFUND_APPROVER: BillUserKey = "abeer"

/** The money of a credit note, fixed when it is issued. */
export type CreditAmounts = {
  subtotal: number
  vat: number
  /** Credited, with VAT. */
  total: number
  /** Off the insurer's claim / the patient's part of the credit. */
  insurer: number
  patient: number
  /** The invoice before and after this credit note (total, insurer, patient). */
  before: { total: number; insurer: number; patient: number }
  after: { total: number; insurer: number; patient: number }
  /** What the patient had paid (net of earlier refunds) and what goes back now. */
  paid: number
  refund: number
}

export type CreditEvent = {
  at: string
  kind: "issued" | "claimAdjusted" | "refunded" | "approvalRequested" | "refundApproved" | "refundRejected"
  /** The design's wording; session events carry facts instead. */
  text?: Bi
  byName?: Bi
  insurer?: string
  refund?: { amount: number; method: RefundMethod; receipt: boolean }
}

export type CreditNote = {
  no: string
  invoiceNo: string
  issuedAt: string
  /** Indexes of the invoice lines it reverses (the invoice keeps them). */
  lines: number[]
  reason: CreditReason
  by: string
  byName: Bi
  amounts: CreditAmounts
  /** The refund due. With `approval` it only goes out once the finance manager approves it. */
  refund?: { amount: number; method: RefundMethod; receipt: boolean; at: string; byName: Bi }
  /**
   * Over REFUND_APPROVAL_LIMIT: the request to the finance manager and the answer. Approved → the money goes back
   * (card: through the terminal provider, 3 to 5 working days). Rejected → no money goes back; the credit stays with
   * the patient (lowers what they owe next) and the approver's note goes to the requester.
   */
  approval?: {
    status: "pending" | "approved" | "rejected"
    approver: BillUserKey
    askedAt: string
    askedBy: Bi
    /** The requester's role when they asked ("reception"). */
    askedRole: Bi
    /** The requester's note for the approver (shown as the reason on Approve the refund); typed notes keep one text. */
    note: Bi
    decidedAt?: string
    decisionNote?: Bi
  }
  /** The insurer's claim, adjusted through NPHIES (old → new amount). */
  claim?: { no: string; from: number; to: number; sentAt?: string }
  zatca: ZatcaRecord
  events: CreditEvent[]
}

/** November's earlier credit note: Mona Al-Qahtani's consultation was billed twice; refunded in cash. */
export const CREDIT_NOTES: CreditNote[] = [
  {
    no: "CN-2611-0011",
    invoiceNo: "INV-2611-0237",
    issuedAt: "2026-11-18T12:40",
    lines: [0],
    reason: "billedTwice",
    by: "u-nora",
    byName: BILL_USERS.nora.name,
    amounts: {
      subtotal: 240,
      vat: 0,
      total: 240,
      insurer: 0,
      patient: 240,
      before: { total: 240, insurer: 0, patient: 240 },
      after: { total: 0, insurer: 0, patient: 0 },
      paid: 240,
      refund: 240,
    },
    refund: { amount: 240, method: "cash", receipt: true, at: "2026-11-18T12:42", byName: BILL_USERS.nora.name },
    zatca: zatca("9c2d7e41-5b08-4a6f-8e13-0f4b6a2d0011", "2026-11-18T12:40", "simplified"),
    events: [
      { at: "2026-11-18T12:40", kind: "issued", byName: BILL_USERS.nora.name },
      { at: "2026-11-18T12:42", kind: "refunded", byName: BILL_USERS.nora.name, refund: { amount: 240, method: "cash", receipt: true } },
    ],
  },
  {
    no: "CN-2611-0013",
    invoiceNo: "INV-2611-0229",
    issuedAt: `${BILL_TODAY}T09:42`,
    lines: [1],
    reason: "notGiven",
    by: "u-nora",
    byName: BILL_USERS.nora.name,
    amounts: {
      subtotal: 920,
      vat: 0,
      total: 920,
      insurer: 0,
      patient: 920,
      before: { total: 1380, insurer: 0, patient: 1380 },
      after: { total: 460, insurer: 0, patient: 460 },
      paid: 1380,
      refund: 920,
    },
    refund: { amount: 920, method: "card", receipt: false, at: `${BILL_TODAY}T09:42`, byName: BILL_USERS.nora.name },
    approval: {
      status: "pending",
      approver: "abeer",
      askedAt: `${BILL_TODAY}T09:42`,
      askedBy: BILL_USERS.nora.name,
      askedRole: bi("reception", "الاستقبال"),
      note: bi("CBCT scan not done · scanner down", "ما انسوّت أشعة CBCT · الجهاز معطل"),
    },
    zatca: zatca("e3b81f5c-6a20-4d97-b1c4-58f2a9c00013", `${BILL_TODAY}T09:42`, "simplified"),
    events: [
      { at: `${BILL_TODAY}T09:42`, kind: "issued", byName: BILL_USERS.nora.name },
      { at: `${BILL_TODAY}T09:42`, kind: "approvalRequested", byName: BILL_USERS.nora.name },
    ],
  },
]

/** Invoices beyond the design's rows (November: 214 in all; INV-2611-0229 is one of the paid ones). */
export const OTHER_INVOICES: Record<InvoiceStatus, number> = { unpaid: 7, part: 3, paid: 194, refunded: 1 }
/** Patient balances on those other unpaid invoices (KPI "Unpaid by patients" SAR 6,420; 3 over 30 days). */
export const OTHER_UNPAID = { balance: 6040.5, over30: 3 }
/** Collected today (cash + cards + insurers' remittances) before this session's payments; last Sunday for the trend. */
export const COLLECTED = { today: 24860, lastSunday: 22196 }

/** Payment terminals at the center. */
export const TERMINALS = [
  { key: "POS-2", label: bi("POS-2 · reception", "POS-2 · الاستقبال") },
  { key: "POS-1", label: bi("POS-1 · pharmacy", "POS-1 · الصيدلية") },
  { key: "POS-3", label: bi("POS-3 · lab", "POS-3 · المختبر") },
]

/* ------------------------------------------------------------------ claims */

export type ClaimStatus = "ready" | "review" | "approved" | "part" | "rejected" | "needsPreauth"

export type Attachment = { name: string; format: "PDF" | "JPG" | "PNG"; size: string }

export type Claim = {
  no: string
  createdAt: string
  invoiceNo: string
  patient: PatientKey
  insurer: string
  amount: number
  status: ClaimStatus
  /** The service the insurer's answer is about. */
  service: Bi
  visitAt: string
  doctor: string
  reasonCode?: string
  reasonText?: Bi
  preauthNo?: string
  submittedAt?: string
  answeredAt?: string
  paidAt?: string
  approvedAmount?: number
  attachments: Attachment[]
  note?: string
  /** Ask for approval: the pre-auth request went to the insurer (waiting for its answer). */
  preauthRequestedAt?: string
  /** Fix & resend: when the corrected claim went back. */
  resentAt?: string
  /** NPHIES bundle / request id (stub). */
  nphiesId?: string
  /** A credit note took part of it off: the amount before, and when the adjustment went to NPHIES. */
  adjusted?: { cn: string; from: number; at: string }
}

export const CLAIMS: Claim[] = [
  {
    no: "CLM-26-01836",
    createdAt: "2026-11-18T10:41",
    invoiceNo: "INV-2611-0236",
    patient: "dosari",
    insurer: "bupa",
    amount: 1075,
    status: "rejected",
    service: bi("Allergy panel (IgE)", "تحليل الحساسية (IgE)"),
    visitAt: "2026-11-18T09:10",
    doctor: "zaki",
    reasonCode: "BE-1-4",
    reasonText: bi("Pre-authorization missing", "ما فيه موافقة مسبقة"),
    submittedAt: "2026-11-18T11:00",
    answeredAt: "2026-11-19T08:30",
    attachments: [],
    nphiesId: "nph-bundle-58120",
  },
  {
    no: "CLM-26-01842",
    createdAt: "2026-11-19T11:20",
    invoiceNo: "INV-2611-0241",
    patient: "shammari",
    insurer: "bupa",
    amount: 667,
    status: "review",
    service: bi("Consultation and lab tests", "كشفية وتحاليل"),
    visitAt: "2026-11-19T09:40",
    doctor: "zaki",
    submittedAt: "2026-11-19T11:20",
    attachments: [],
    nphiesId: "nph-bundle-58177",
  },
  {
    no: "CLM-26-01841",
    createdAt: "2026-11-19T10:13",
    invoiceNo: "INV-2611-0240",
    patient: "haddad",
    insurer: "tawuniya",
    amount: 378,
    status: "approved",
    service: bi("Consultation and lab tests", "كشفية وتحاليل"),
    visitAt: "2026-11-19T09:20",
    doctor: "odeh",
    submittedAt: "2026-11-19T11:20",
    answeredAt: "2026-11-20T09:00",
    paidAt: "2026-11-21",
    approvedAmount: 378,
    attachments: [],
    nphiesId: "nph-bundle-58176",
  },
  {
    no: "CLM-26-01839",
    createdAt: "2026-11-18T16:21",
    invoiceNo: "INV-2611-0238",
    patient: "ahmed",
    insurer: "medgulf",
    amount: 517.5,
    status: "part",
    service: bi("Consultation and cryotherapy", "كشفية وعلاج بالتبريد"),
    visitAt: "2026-11-18T15:30",
    doctor: "otaibi",
    submittedAt: "2026-11-18T17:00",
    answeredAt: "2026-11-20T10:15",
    approvedAmount: 460,
    reasonCode: "CV-2-1",
    reasonText: bi("Cryotherapy priced above the agreement", "التبريد أغلى من سعر الاتفاقية"),
    attachments: [],
    nphiesId: "nph-bundle-58141",
  },
  {
    no: "CLM-26-01835",
    createdAt: "2026-11-17T13:16",
    invoiceNo: "INV-2611-0235",
    patient: "mutairi",
    insurer: "alrajhi",
    amount: 621,
    status: "ready",
    service: bi("Consultation and nebulizer", "كشفية وجلسة بخار"),
    visitAt: "2026-11-17T12:30",
    doctor: "saud",
    attachments: [],
  },
  {
    no: "CLM-26-01833",
    createdAt: "2026-11-17T09:31",
    invoiceNo: "INV-2611-0231",
    patient: "subaie",
    insurer: "bupa",
    amount: 1480,
    status: "needsPreauth",
    service: bi("MRI knee", "رنين مغناطيسي للركبة"),
    visitAt: "2026-11-17T08:40",
    doctor: "mansour",
    attachments: [],
  },
]

/**
 * Claims beyond the design's rows (November). Ready claims per insurer make the Submit batch add up:
 * Bupa 7 · SAR 10,950, Tawuniya 3 · SAR 4,860, Al Rajhi 2 · SAR 2,610 (one of them is CLM-26-01835).
 */
export const OTHER_CLAIMS = {
  ready: [
    { insurer: "bupa", count: 7, amount: 10950 },
    { insurer: "tawuniya", count: 3, amount: 4860 },
    { insurer: "alrajhi", count: 1, amount: 1989 },
  ],
  review: { count: 30, amount: 46141.25 },
  rejected: 6,
  needsPreauth: 0,
  approved: 120,
  part: 4,
  /** Paid this month, SAR, from 5 insurers. */
  paidAmount: 211922,
  /** Insurers that paid this month (design: "from 5 insurers"). */
  paidInsurers: 5,
  answerDays: 2.1,
  rejectedPct: 3.2,
}

/** NPHIES rejection codes the center sees most (Fix claim shows the insurer's code + text). */
export const REJECTION_CODES: Record<string, Bi> = {
  "BE-1-4": bi("pre-authorization needed for the allergy panel", "لازم موافقة مسبقة لتحليل الحساسية"),
  "CV-2-1": bi("price above the agreement", "السعر فوق الاتفاقية"),
}

/* ------------------------------------------------------------------ contracts */

/**
 * Billing contracts: staff (employment and locum, drafted by HR · v13.4), partners (labs, suppliers, services) and
 * insurers. The staff pieces live in their own files (staff-data, staff-terms, staff-form, staff-roster) so they can
 * move to an HR module later; signing (components/signing) and templates (lib/contract-templates) are shared.
 */
export type ContractKind = "staff" | "partner" | "insurer"
export type ContractStatus = "draft" | "awaitingYou" | "awaitingThem" | "signed" | "ending" | "ended"
export type SignerStatus = "waiting" | "signed"

export type Signer = {
  order: number
  initials: string
  name: Bi
  role: Bi
  /** Arabic verb agreement ("وقّعت" / "وقّع"). */
  female?: boolean
  /** "center" = signs for Al Noor (only the authorized signatory); "party" = the other side. */
  side: "center" | "party"
  /** The user who signs for the center (side "center"): matched against the signed-in user for "you" / "Your turn". */
  userId?: string
  mobile: string
  /** Stored in full, shown masked to its last 3 digits. */
  nationalId: string
  status: SignerStatus
  signedAt?: string
  method: "nafath"
  /** Nafath transaction id and the signed PDF hash (stored per signature). */
  nafathTxn?: string
  pdfHash?: string
  /** Add a signer · "Approves only": confirms in order with Nafath, but isn't a party to the contract. */
  does?: "approves"
}

export type Clause = { key: string; title: Bi; text: Bi }

/** Contract activity: the design's lines carry their text; session events carry facts, worded in the reader's language. */
export type ContractEvent = { at: string; text?: Bi; kind?: "signed" | "locked" | "copies" | "filed" | "sent" | "drafted"; who?: Bi }

/** The other side of a contract: an employee (staff) or a company (partner or insurer). */
export type Party = {
  /** Staff contracts: the employee (avatar, national ID and SCFHS licence lines). */
  kind?: "employee"
  /** Arabic agreement for an employee ("الموظفة"). */
  female?: boolean
  /** Employee: national ID (stored in full, shown masked) and SCFHS licence. */
  nationalId?: string
  licence?: { no: string; validTo: string }
  initials: string
  name: Bi
  /** How sentences name the party ("Al Borg"). */
  short?: Bi
  /** List subtitle: what the company does. */
  role: Bi
  /** Company CR. */
  cr?: string
  city?: Bi
  contact?: { name: Bi; role: Bi; mobile: string; female?: boolean }
  /** Billing insurer id, the shared partner record id (lib/mock/partners) or the staff roster key, where the party exists elsewhere. */
  ref?: string
}
export type { StaffTerms }

export type PartnerTerms = { pricing: Bi; paymentDays: number; serviceLevel?: Bi; accreditation?: Bi; liabilityInsurance?: boolean }
export type InsurerTerms = {
  discountPct: number
  copayPct: number
  capPerVisit?: number
  /** Member classes the co-pay (and its cap) covers. */
  classes?: InsurerClass[]
  preauthAbove?: number
  preauthImaging?: boolean
  preauthDental?: boolean
  paymentDays: number
  claimDeadlineDays: number
  /** Our price list the discount applies to. */
  priceList?: string
  /** Claims go through NPHIES (one batch every evening). */
  nphies?: boolean
}

export type Contract = {
  no: string
  kind: ContractKind
  /** Detail line under the type ("reference lab", "provider agreement", …). */
  kindDetail: Bi
  party: Party
  /** The template (library id) and its version this contract was made from; signed contracts never change. */
  template: string
  templateVersion: number
  version: number
  draftedAt: string
  draftedBy: BillUserKey
  /** Staff: the clinic and branch they work in ("Pediatrics · Riyadh"). */
  department?: Bi
  start: string
  end: string
  autoRenew: boolean
  noticeDays: number
  terms: { staff?: StaffTerms; partner?: PartnerTerms; insurer?: InsurerTerms }
  clauses: Clause[]
  files: BillDocument[]
  signers: Signer[]
  /** Add a signer · "Gets a copy": not in the signing order; gets the signed copy with the parties. */
  copies?: { name: Bi; role: Bi; mobile: string; side: "center" | "party" }[]
  /** True once sent for signature (draft before). */
  sent: boolean
  /** When it went out for signature, and the last SMS reminder (Needs attention: "Sent 16 Nov · reminded 20 Nov"). */
  sentAt?: string
  remindedAt?: string
  /** Locked after the last signature: no edits, copies sent, filed with the party. */
  locked: boolean
  pages: number
  verifyCode: string
  events: ContractEvent[]
}

const signer = (order: number, s: Omit<Signer, "order" | "method">): Signer => ({ order, method: "nafath", ...s })
/** A center signature by one of the center's users (an authorized signatory). */
export const centerSigner = (key: BillUserKey, order: number, status: SignerStatus = "waiting", signedAt?: string): Signer => {
  const u = BILL_USERS[key]
  return signer(order, {
    initials: u.initials,
    name: u.name,
    role: u.role,
    side: "center",
    userId: u.id,
    mobile: u.mobile,
    nationalId: u.nationalId,
    status,
    signedAt,
    ...(signedAt ? { nafathTxn: `NFD-${signedAt.replace(/\D/g, "").slice(2, 12)}`, pdfHash: `sha256:${signedAt.replace(/\D/g, "")}f0` } : {}),
  })
}
const faisal = (order: number, status: SignerStatus, signedAt?: string) => centerSigner("faisal", order, status, signedAt)

const signedBy = (s: Omit<Signer, "order" | "method" | "status">, order: number, at: string) =>
  signer(order, { ...s, status: "signed", signedAt: at, nafathTxn: `NFD-${at.replace(/\D/g, "").slice(2, 12)}`, pdfHash: `sha256:${at.replace(/\D/g, "")}a1` })

/**
 * Optional clauses per contract type — New contract's checklist (the template's own clauses always print; these are
 * added when ticked). Stored in Arabic and English.
 */
export const CLAUSES: Record<ContractKind, Clause[]> = {
  staff: STAFF_CLAUSES,
  partner: [
    { key: "pdpl", title: bi("Patient data protection (PDPL)", "حماية بيانات المرضى (نظام حماية البيانات)"), text: bi("", "") },
    { key: "confidentiality", title: bi("Confidentiality", "السرية"), text: bi("", "") },
    { key: "accreditation", title: bi("CBAHI or CAP accreditation required", "لازم اعتماد سباهي أو CAP"), text: bi("", "") },
    { key: "liability", title: bi("Liability insurance", "تأمين المسؤولية"), text: bi("", "") },
    { key: "nonCompete", title: bi("No working with competitors", "عدم العمل مع المنافسين"), text: bi("", "") },
  ],
  insurer: [
    { key: "pdpl", title: bi("Patient data protection (PDPL)", "حماية بيانات المرضى (نظام حماية البيانات)"), text: bi("", "") },
    { key: "cchiUnified", title: bi("CCHI unified policy terms", "شروط الوثيقة الموحدة لمجلس الضمان"), text: bi("", "") },
    { key: "claims15", title: bi("Claims answered within 15 days", "الرد على المطالبات خلال 15 يوم"), text: bi("", "") },
    { key: "appeals30", title: bi("Appeals on rejections within 30 days", "الاعتراض على الرفض خلال 30 يوم"), text: bi("", "") },
    { key: "pricesPrivate", title: bi("Our prices not shared with other insurers", "أسعارنا ما تنعطى لشركات ثانية"), text: bi("", "") },
  ],
}

/**
 * Add clauses · Clause library: ready clauses in Arabic and English (checked by the center's lawyer). `inTemplate` ones
 * are already in every template ("Already in this template") and can't be added again.
 */
export type LibraryClause = Clause & { summary: Bi; inTemplate?: boolean }
export const CLAUSE_LIBRARY: LibraryClause[] = [
  {
    key: "noPoaching",
    title: bi("Not taking our patients", "عدم أخذ مرضانا"),
    summary: bi("For 1 year after the contract ends", "لمدة سنة بعد نهاية العقد"),
    text: bi("Doesn't approach or take the center's patients for one year after the contract ends.", "ما يتواصل مع مرضى المجمع ولا ياخذهم لمدة سنة بعد نهاية العقد."),
  },
  {
    key: "continuity",
    title: bi("Business continuity", "استمرار الخدمة"),
    summary: bi("Backup plan if they can't deliver", "خطة بديلة إذا ما قدروا يقدمون الخدمة"),
    text: bi("Keeps a backup plan so the service carries on if they can't deliver, and tells the center straight away.", "عنده خطة بديلة عشان تستمر الخدمة إذا ما قدر يقدمها، ويبلغ المجمع على طول."),
  },
  {
    key: "antiBribery",
    title: bi("Anti-bribery", "مكافحة الرشوة"),
    summary: bi("Saudi anti-bribery law applies", "ينطبق نظام مكافحة الرشوة"),
    text: bi("Both sides follow the Saudi Anti-Bribery Law: no gifts or payments to win or keep business.", "يلتزم الطرفين بنظام مكافحة الرشوة، وما فيه هدايا أو مبالغ عشان كسب الشغل أو استمراره."),
  },
  {
    key: "forceMajeure",
    title: bi("Force majeure", "القوة القاهرة"),
    summary: bi("Already in this template", "موجود في النموذج"),
    text: bi("Neither side is liable for delays caused by events outside their control.", "ما يتحمل أي طرف التأخير بسبب ظروف خارجة عن إرادته."),
    inTemplate: true,
  },
]

const ALBORG = PARTNER_ORGS.alborg
const SMILE = PARTNER_ORGS.smile

/** Al Borg's CEO (the party signer on CTR-26-030 and their registered contact). */
const MAJED = { initials: "MG", name: bi("Majed Al-Ghamdi", "ماجد الغامدي"), mobile: "+966 55 310 2290", nationalId: "1033829105" }

/** The drawn staff contracts (v13.4): Dr. Lama Al-Saud, Hanan Al-Otaibi, Dr. Ahmed Zaki (staff-data). */
const STAFF_DRAWN = staffContracts({ centerSigner, signedBy, signatory: CENTER.signatory })

/** The design's 11 contracts, in the list's order (Contracts · "Showing 11 of 64"). */
export const CONTRACTS: Contract[] = [
  STAFF_DRAWN.lama,
  {
    no: "CTR-26-030",
    kind: "partner",
    kindDetail: bi("reference lab", "مختبر مرجعي"),
    party: {
      initials: ALBORG.initials,
      name: ALBORG.name,
      short: ALBORG.short,
      role: ALBORG.role,
      cr: ALBORG.cr,
      city: ALBORG.city,
      contact: { name: MAJED.name, role: bi("CEO", "الرئيس التنفيذي"), mobile: MAJED.mobile },
      ref: ALBORG.id,
    },
    template: "partner-reference-lab",
    templateVersion: 3,
    version: 2,
    draftedAt: "2026-11-14",
    draftedBy: "abeer",
    start: "2026-12-01",
    end: "2027-11-30",
    autoRenew: true,
    noticeDays: 60,
    terms: { partner: { pricing: bi("Their price list less 10%", "قائمة أسعارهم ناقص 10%"), paymentDays: 30, serviceLevel: bi("48 h for routine tests", "48 ساعة للتحاليل العادية"), accreditation: bi("CAP", "CAP"), liabilityInsurance: true } },
    clauses: [
      {
        key: "services",
        title: bi("Services", "الخدمات"),
        text: bi(
          "The reference tests we send out: special chemistry, hormones, genetics and pathology, as listed in Annex A.",
          "التحاليل المرجعية اللي نرسلها: الكيمياء الخاصة والهرمونات والجينات والأنسجة، حسب الملحق أ."
        ),
      },
      {
        key: "term",
        title: bi("Term", "المدة"),
        text: fromDay("2026-12-01", (d) => `1 year from ${d}. Renews for the same term unless either side gives notice.`, (d) => `سنة من ${d}، ويتجدد لنفس المدة إلا إذا أشعر أحد الطرفين.`),
      },
      {
        key: "prices",
        title: bi("Prices and payment", "الأسعار والدفع"),
        text: bi("Al Borg's 2026 price list less 10%. We pay within 30 days of their monthly invoice.", "قائمة أسعار البرج 2026 ناقص 10%، وندفع خلال 30 يوم من فاتورتهم الشهرية."),
      },
      {
        key: "turnaround",
        title: bi("Turnaround and quality", "مدة النتائج والجودة"),
        text: bi(
          "Routine results within 48 hours, critical values phoned in within 1 hour. CAP accreditation kept valid.",
          "النتائج العادية خلال 48 ساعة، والقيم الحرجة يبلّغون عنها بالجوال خلال ساعة، ويبقى اعتماد CAP ساري."
        ),
      },
      {
        key: "pdpl",
        title: bi("Patient data", "بيانات المرضى"),
        text: bi(
          "Al Borg keeps patient information private under the PDPL and uses it only to run the tests.",
          "البرج يحافظ على سرية بيانات المرضى حسب نظام حماية البيانات الشخصية، وما يستخدمها إلا للتحاليل."
        ),
      },
      {
        key: "end",
        title: bi("Ending the contract", "إنهاء العقد"),
        text: bi(
          "60 days' written notice from either side. Samples already received are still tested and reported.",
          "إشعار كتابي قبل 60 يوم من أي طرف، والعينات اللي وصلت تنفحص وتطلع نتايجها."
        ),
      },
    ],
    files: [
      { id: "030-price", kind: "priceList", title: bi("Al Borg price list 2026", "قائمة أسعار البرج 2026"), file: "AlBorg-price-list-2026.xlsx", format: "XLSX", detail: bi("1.2 MB", "1.2 MB"), status: "valid", version: 1 },
      { id: "030-cap", kind: "accreditation", title: bi("CAP accreditation", "اعتماد CAP"), file: "CAP-accreditation.pdf", format: "PDF", detail: bi("840 KB", "840 KB"), validTo: "2027-08-31", status: "valid", version: 1 },
    ],
    signers: [signedBy({ ...MAJED, role: bi("Al Borg · CEO", "البرج · الرئيس التنفيذي"), side: "party" }, 1, "2026-11-20T09:14"), centerSigner(CENTER.signatory, 2)],
    sent: true,
    sentAt: "2026-11-14",
    locked: false,
    pages: 4,
    verifyCode: "CTR-7KQ2",
    events: [
      { at: "2026-11-14", text: bi("Drafted by Abeer Al-Sulami", "كتبته عبير السلمي") },
      { at: "2026-11-14", text: bi("Sent to Majed Al-Ghamdi by SMS", "انرسل لماجد الغامدي برسالة") },
      { at: "2026-11-19", text: bi("Opened by Majed", "فتحه ماجد") },
      { at: "2026-11-20", text: bi("Signed by Majed with Nafath", "وقّعه ماجد عبر نفاذ") },
    ],
  },
  {
    no: "CTR-26-029",
    kind: "insurer",
    kindDetail: bi("provider agreement", "اتفاقية مقدم خدمة"),
    party: { initials: "ML", name: bi("Malath", "ملاذ"), role: bi("Provider agreement", "اتفاقية مقدم خدمة"), cr: "1010156711", city: bi("Riyadh", "الرياض"), ref: "malath" },
    template: "insurer-cchi",
    templateVersion: 2,
    version: 1,
    draftedAt: "2026-11-15",
    draftedBy: "abeer",
    start: "2027-01-01",
    end: "2028-12-31",
    autoRenew: true,
    noticeDays: 60,
    terms: { insurer: { discountPct: 10, copayPct: 10, preauthAbove: 1000, preauthImaging: true, paymentDays: 45, claimDeadlineDays: 30 } },
    clauses: [],
    files: [],
    signers: [
      faisal(1, "signed", "2026-11-16T10:05"),
      signer(2, { initials: "MA", name: bi("Malath provider relations", "علاقات مقدمي الخدمة · ملاذ"), role: bi("Malath", "ملاذ"), side: "party", mobile: "+966 11 410 5500", nationalId: "1077120539", status: "waiting" }),
    ],
    sent: true,
    sentAt: "2026-11-16",
    remindedAt: "2026-11-20",
    locked: false,
    pages: 18,
    verifyCode: "CTR-3MX8",
    events: [
      { at: "2026-11-16", text: bi("Sent to Malath", "انرسل لملاذ") },
      { at: "2026-11-20", text: bi("Reminder sent to Malath", "انرسل تذكير لملاذ") },
    ],
  },
  {
    no: "CTR-26-028",
    kind: "partner",
    kindDetail: bi("outpatient prescriptions", "الوصفات الخارجية"),
    party: {
      initials: "NH",
      name: bi("Nahdi Pharmacies", "صيدليات النهدي"),
      short: bi("Nahdi", "النهدي"),
      role: bi("Outpatient prescriptions", "الوصفات الخارجية"),
      cr: "4030034110",
      city: bi("Jeddah", "جدة"),
      contact: { name: bi("Waleed Al-Harbi", "وليد الحربي"), role: bi("Corporate sales", "مبيعات الشركات"), mobile: "+966 55 270 4418" },
    },
    template: "partner-supplies",
    templateVersion: 2,
    version: 1,
    draftedAt: "2026-11-21",
    draftedBy: "abeer",
    start: "2027-01-01",
    end: "2027-12-31",
    autoRenew: true,
    noticeDays: 60,
    terms: { partner: { pricing: bi("Fixed price list", "قائمة أسعار ثابتة"), paymentDays: 30 } },
    clauses: CLAUSES.partner.slice(0, 2),
    files: [],
    signers: [
      signer(1, { initials: "WH", name: bi("Waleed Al-Harbi", "وليد الحربي"), role: bi("Nahdi · Corporate sales", "النهدي · مبيعات الشركات"), side: "party", mobile: "+966 55 270 4418", nationalId: "1068820413", status: "waiting" }),
      centerSigner(CENTER.signatory, 2),
    ],
    sent: false,
    locked: false,
    pages: 5,
    verifyCode: "CTR-4NH2",
    events: [{ at: "2026-11-21", text: bi("Drafted by Abeer Al-Sulami", "كتبته عبير السلمي") }],
  },
  STAFF_DRAWN.hanan,
  {
    no: "CTR-25-118",
    kind: "insurer",
    kindDetail: bi("provider agreement", "اتفاقية مقدم خدمة"),
    party: { initials: "MG", name: bi("MedGulf", "ميدغلف"), role: bi("Provider agreement", "اتفاقية مقدم خدمة"), cr: "1010174630", city: bi("Riyadh", "الرياض"), ref: "medgulf" },
    template: "insurer-cchi",
    templateVersion: 2,
    version: 1,
    draftedAt: "2024-12-01",
    draftedBy: "abeer",
    start: "2025-01-01",
    end: "2026-12-31",
    autoRenew: false,
    noticeDays: 60,
    terms: { insurer: { discountPct: 10, copayPct: 10, preauthAbove: 1000, preauthImaging: true, paymentDays: 60, claimDeadlineDays: 30 } },
    clauses: [],
    files: [],
    signers: [
      faisal(1, "signed", "2024-12-10T11:30"),
      signedBy({ initials: "MG", name: bi("MedGulf provider relations", "علاقات مقدمي الخدمة · ميدغلف"), role: bi("MedGulf", "ميدغلف"), side: "party", mobile: "+966 11 405 5566", nationalId: "1066021804" }, 2, "2024-12-14T13:02"),
    ],
    sent: true,
    locked: true,
    pages: 20,
    verifyCode: "CTR-1QF6",
    events: [],
  },
  {
    no: "CTR-26-019",
    kind: "insurer",
    kindDetail: bi("provider agreement", "اتفاقية مقدم خدمة"),
    party: { initials: "TW", name: bi("Tawuniya", "التعاونية"), role: bi("Provider agreement", "اتفاقية مقدم خدمة"), cr: "1010061695", city: bi("Riyadh", "الرياض"), ref: "tawuniya" },
    template: "insurer-cchi",
    templateVersion: 2,
    version: 1,
    draftedAt: "2025-11-20",
    draftedBy: "abeer",
    start: "2026-01-01",
    end: "2027-12-31",
    autoRenew: true,
    noticeDays: 90,
    terms: { insurer: { discountPct: 12, copayPct: 20, preauthAbove: 1000, preauthImaging: true, paymentDays: 45, claimDeadlineDays: 30 } },
    clauses: [],
    files: [],
    signers: [
      faisal(1, "signed", "2025-12-02T10:40"),
      signedBy({ initials: "TW", name: bi("Tawuniya provider relations", "علاقات مقدمي الخدمة · التعاونية"), role: bi("Tawuniya", "التعاونية"), side: "party", mobile: "+966 11 252 5800", nationalId: "1059902117" }, 2, "2025-12-09T12:15"),
    ],
    sent: true,
    locked: true,
    pages: 20,
    verifyCode: "CTR-9TW5",
    events: [],
  },
  {
    no: "CTR-26-022",
    kind: "partner",
    kindDetail: bi("crowns and bridges", "التيجان والجسور"),
    // The list names what the contract covers (crowns and bridges); the company record says what Smile is (a dental lab).
    party: { initials: SMILE.initials, name: SMILE.name, short: SMILE.short, role: bi("Crowns and bridges", "التيجان والجسور"), cr: SMILE.cr, city: SMILE.city, ref: SMILE.id },
    template: "partner-supplies",
    templateVersion: 2,
    version: 1,
    draftedAt: "2026-09-15",
    draftedBy: "abeer",
    start: "2026-10-01",
    end: "2027-09-30",
    autoRenew: true,
    noticeDays: 60,
    terms: { partner: { pricing: bi("Fixed price list", "قائمة أسعار ثابتة"), paymentDays: 30 } },
    clauses: CLAUSES.partner.slice(0, 2),
    files: [],
    signers: [
      signedBy({ initials: "SD", name: SMILE.name, role: bi("Owner", "المالك"), side: "party", mobile: "+966 55 600 1820", nationalId: "1055418820" }, 1, "2026-09-20T12:00"),
      faisal(2, "signed", "2026-09-21T09:30"),
    ],
    sent: true,
    locked: true,
    pages: 5,
    verifyCode: "CTR-8DL3",
    events: [],
  },
  {
    no: "CTR-25-090",
    kind: "partner",
    kindDetail: bi("cleaning and waste", "النظافة والنفايات الطبية"),
    party: { initials: "RF", name: bi("Rawabi Facility Services", "روابي للخدمات"), role: bi("Cleaning and waste", "النظافة والنفايات الطبية"), cr: "1010287744", city: bi("Riyadh", "الرياض") },
    template: "partner-services",
    templateVersion: 1,
    version: 1,
    draftedAt: "2025-06-10",
    draftedBy: "abeer",
    start: "2025-07-01",
    end: "2027-06-30",
    autoRenew: true,
    noticeDays: 60,
    terms: { partner: { pricing: bi("Monthly fee", "رسوم شهرية"), paymentDays: 30 } },
    clauses: CLAUSES.partner.slice(0, 2),
    files: [],
    signers: [
      signedBy({ initials: "RF", name: bi("Rawabi Facility Services", "روابي للخدمات"), role: bi("Manager", "المدير"), side: "party", mobile: "+966 55 230 7744", nationalId: "1044287744" }, 1, "2025-06-18T11:00"),
      faisal(2, "signed", "2025-06-19T10:00"),
    ],
    sent: true,
    locked: true,
    pages: 6,
    verifyCode: "CTR-2RW7",
    events: [],
  },
  {
    no: "CTR-25-102",
    kind: "partner",
    kindDetail: bi("patient transfer", "نقل المرضى"),
    party: { initials: "HA", name: bi("Hala Ambulance", "هلا للإسعاف"), short: bi("Hala", "هلا"), role: bi("Patient transfer", "نقل المرضى"), cr: "1010462281", city: bi("Riyadh", "الرياض") },
    template: "partner-transfer",
    templateVersion: 1,
    version: 1,
    draftedAt: "2025-08-12",
    draftedBy: "abeer",
    start: "2025-09-01",
    end: "2027-08-31",
    autoRenew: true,
    noticeDays: 60,
    terms: { partner: { pricing: bi("Monthly fee", "رسوم شهرية"), paymentDays: 30, serviceLevel: bi("Ambulance within 30 min", "الإسعاف خلال 30 دقيقة") } },
    clauses: CLAUSES.partner.slice(0, 2),
    files: [],
    signers: [
      signedBy({ initials: "HA", name: bi("Hala Ambulance", "هلا للإسعاف"), role: bi("Operations manager", "مدير العمليات"), side: "party", mobile: "+966 55 818 2290", nationalId: "1050662281" }, 1, "2025-08-20T10:30"),
      faisal(2, "signed", "2025-08-21T09:15"),
    ],
    sent: true,
    locked: true,
    pages: 5,
    verifyCode: "CTR-5HL8",
    events: [],
  },
  STAFF_DRAWN.zaki,
]

/** Contracts beyond the design's rows (64 in all: 38 staff, 17 partners, 9 insurers). */
export const OTHER_CONTRACTS = {
  staff: OTHER_STAFF_CONTRACTS,
  partner: 12,
  insurer: 6,
  /** Of those, waiting for the other side's signature (To sign · 4 = 3 sample + 1 here). */
  awaitingThem: 1,
  awaitingYou: 0,
  /** Ending within 90 days (KPI "2 ending" = MedGulf + Saudi German Hospital here). */
  ending: 1,
}

/* ------------------------------------------------------------------ overview */

/**
 * Money in · the last 2 working weeks (Sun–Thu) ending today, SAR thousands, split patients / insurers (design v9.6).
 * The design's values fill the 9 working days before today (derived from BILL_TODAY, so the chart always ends on the
 * demo clock's day); today's bar is the live "Collected today", split like the design's today (8.6 / 16.3).
 */
const MONEY_IN_SPLIT: [number, number][] = [
  [14.2, 24.0],
  [16.1, 25.2],
  [13.4, 22.9],
  [17.0, 27.1],
  [11.3, 19.8],
  [15.2, 24.9],
  [18.1, 28.0],
  [14.0, 25.1],
  [16.3, 26.8],
]
/** Today's patients share of what's collected so far (design: 8.6 of 24.9). */
export const MONEY_IN_TODAY_PATIENTS = 8.6 / 24.9
/** The 10 working days before the chart, SAR (the "+8% vs the 2 weeks before" badge). */
export const MONEY_IN_PREVIOUS = 355_000

/** The `n` working days (Sun–Thu; Fri–Sat weekend) before `iso`, oldest first. */
export function workingDaysBefore(iso: string, n: number) {
  const out: string[] = []
  const d = new Date(`${iso}T12:00:00Z`)
  while (out.length < n) {
    d.setUTCDate(d.getUTCDate() - 1)
    const wd = d.getUTCDay()
    if (wd !== 5 && wd !== 6) out.unshift(d.toISOString().slice(0, 10))
  }
  return out
}

export const MONEY_IN_DAYS: { day: string; patients: number; insurers: number }[] = workingDaysBefore(BILL_TODAY, MONEY_IN_SPLIT.length).map((day, i) => ({
  day,
  patients: MONEY_IN_SPLIT[i][0],
  insurers: MONEY_IN_SPLIT[i][1],
}))
/** "Who paid this month": patients (cash and cards) share, percent; insurers carry their own paidShare; the rest is other insurers. */
export const PATIENTS_PAID_SHARE = 38
/** Collected this month so far (1st → today), SAR. */
export const MONTH_PAID_TOTAL = 612_800

/* ------------------------------------------------------------------ new contract */

/**
 * The contract templates library (brief §4 · Templates), on the shared template engine (lib/contract-templates): a
 * template has versions; only one is published at a time and new contracts use it. Editing a published template makes
 * a new draft version; publishing it archives the old one. The finance manager owns the Partner and Insurer templates.
 */
export type TemplateVersion = EngineVersion<BillUserKey>
export type { TemplateClause }
export type ContractTemplate = EngineTemplate<ContractKind, BillUserKey> & {
  /** Staff: a locum template (New contract preselects Locum). */
  locum?: boolean
}

/**
 * Template editor · "Insert a blank": the blanks New contract fills, per type (partner as drawn in the v9.3 editor;
 * insurer: its template placeholders).
 */
export const INSERTABLE: Record<ContractKind, string[]> = {
  staff: STAFF_INSERTABLE,
  partner: ["{partner_name}", "{price_list}", "{discount}", "{payment_days}", "{start_date}", "{results_hours}"],
  insurer: ["{insurer_name}", "{cchi_licence}", "{discount}", "{copay}", "{preauth_rule}", "{start_date}"],
}

/**
 * Clause text as written in the published partner and insurer templates (keyed by the English title; others start
 * empty). Staff templates keep their own wording (STAFF_TEMPLATE_TEXTS in staff-data).
 */
export const TEMPLATE_TEXTS: Record<string, Bi> = {
  Services: bi("The reference tests we send to {partner_name}, as listed in Annex A.", "التحاليل المرجعية اللي نرسلها لـ {partner_name}، حسب الملحق أ."),
  Term: bi("1 year from {start_date}. Renews for the same term unless either side gives notice.", "سنة من {start_date}، ويتجدد لنفس المدة إلا إذا أشعر أحد الطرفين."),
  "Prices and payment": bi("Prices follow {price_list} less {discount}. We pay within 45 days of the monthly invoice.", "الأسعار حسب {price_list} ناقص {discount}، وندفع خلال 45 يوم من الفاتورة الشهرية."),
  "Turnaround and quality": bi(
    "Routine results within {results_hours} hours, critical values phoned in within 1 hour. Accreditation kept valid.",
    "النتائج العادية خلال {results_hours} ساعة، والقيم الحرجة يبلّغون عنها بالجوال خلال ساعة، ويبقى الاعتماد ساري."
  ),
  "Patient data": bi("{partner_name} keeps patient information private under the PDPL and uses it only to run the tests.", "{partner_name} يحافظ على سرية بيانات المرضى حسب نظام حماية البيانات الشخصية، وما يستخدمها إلا للتحاليل."),
  "Ending the contract": bi("30 days' written notice from either side. Samples already received are still tested and reported.", "إشعار كتابي قبل 30 يوم من أي طرف، والعينات اللي وصلت تنفحص وتطلع نتايجها."),
}
const PARTNER_PH = ["{partner_name}", "{cr_number}", "{price_list}", "{discount}", "{payment_days}", "{start_date}"]
const INSURER_PH = ["{insurer_name}", "{cchi_licence}", "{discount}", "{copay}", "{preauth_rule}", "{start_date}"]

export const TEMPLATE_LIBRARY: ContractTemplate[] = [
  ...STAFF_TEMPLATES,
  {
    id: "partner-reference-lab",
    kind: "partner",
    name: bi("Reference lab services", "خدمات المختبر المرجعي"),
    clauses: [
      bi("Services", "الخدمات"),
      bi("Term", "المدة"),
      bi("Prices and payment", "الأسعار والدفع"),
      bi("Turnaround and quality", "مدة النتائج والجودة"),
      bi("Patient data", "بيانات المرضى"),
      bi("Ending the contract", "إنهاء العقد"),
    ],
    placeholders: PARTNER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 3,
    versions: [
      { version: 3, status: "published", at: "2026-10-18", by: "faisal" },
      { version: 2, status: "archived", at: "2025-10-01", by: "faisal", signedOn: 2 },
      { version: 1, status: "archived", at: "2025-01-15", by: "faisal" },
    ],
  },
  {
    id: "partner-supplies",
    kind: "partner",
    name: bi("Supplies and equipment", "التوريد والأجهزة"),
    clauses: [bi("What is supplied", "التوريد"), bi("Prices and payment", "الأسعار والدفع"), bi("Delivery and warranty", "التسليم والضمان"), bi("Ending the contract", "إنهاء العقد")],
    placeholders: PARTNER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 6,
    versions: [
      { version: 2, status: "published", at: "2026-06-02", by: "faisal" },
      { version: 1, status: "archived", at: "2025-01-20", by: "faisal", signedOn: 4 },
    ],
  },
  {
    id: "partner-services",
    kind: "partner",
    name: bi("Facility services", "خدمات المرافق"),
    clauses: [bi("The service", "الخدمة"), bi("Monthly fee and payment", "الرسوم الشهرية والدفع"), bi("Service level", "مستوى الخدمة"), bi("Ending the contract", "إنهاء العقد")],
    placeholders: PARTNER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 2,
    versions: [{ version: 1, status: "published", at: "2026-01-15", by: "faisal" }],
  },
  {
    id: "partner-transfer",
    kind: "partner",
    name: bi("Patient transfer", "نقل المرضى"),
    clauses: [bi("The service", "الخدمة"), bi("Response times", "أوقات الاستجابة"), bi("Prices and payment", "الأسعار والدفع"), bi("Ending the contract", "إنهاء العقد")],
    placeholders: PARTNER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 1,
    versions: [{ version: 1, status: "published", at: "2026-09-09", by: "abeer" }],
  },
  {
    id: "partner-pharmacy",
    kind: "partner",
    name: bi("Outpatient pharmacy", "الصيدلية الخارجية"),
    clauses: [
      bi("The service", "الخدمة"),
      bi("E-prescriptions through Wasfaty", "الوصفات الإلكترونية عبر وصفتي"),
      bi("Prices and payment", "الأسعار والدفع"),
      bi("Patient data", "بيانات المرضى"),
      bi("Ending the contract", "إنهاء العقد"),
    ],
    placeholders: PARTNER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 0,
    versions: [{ version: 1, status: "draft", at: BILL_TODAY, by: "abeer" }],
  },
  {
    id: "insurer-cchi",
    kind: "insurer",
    name: bi("Provider agreement · CCHI", "اتفاقية مقدم خدمة · المجلس"),
    basis: bi("CCHI provider template", "نموذج مجلس الضمان لمقدمي الخدمة"),
    clauses: [
      bi("The network", "الشبكة"),
      bi("Prices and discount", "الأسعار والخصم"),
      bi("Patient co-pay", "نسبة تحمل المريض"),
      bi("Pre-authorization", "الموافقة المسبقة"),
      bi("Claims through NPHIES", "المطالبات عبر نفيس"),
      bi("Payment", "الدفع"),
      bi("Ending the agreement", "إنهاء الاتفاقية"),
    ],
    placeholders: INSURER_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 5,
    versions: [
      // The draft adds an eighth clause (the library shows 8 clauses for v3).
      { version: 3, status: "draft", at: BILL_TODAY, by: "faisal", extraClauses: [bi("Appeals on rejections", "الاعتراض على الرفض")] },
      { version: 2, status: "published", at: "2026-08-20", by: "faisal" },
      { version: 1, status: "archived", at: "2024-11-01", by: "faisal", signedOn: 4 },
    ],
  },
]

/** Insurer agreements: our price lists, and the pre-authorization rules and member classes New contract offers. */
export const PRICE_LISTS: { key: string; label: Bi }[] = [
  { key: "pl-2027", label: bi("Our 2027 price list", "قائمة أسعارنا 2027") },
  { key: "pl-2026", label: bi("Our 2026 price list", "قائمة أسعارنا 2026") },
]
export const PREAUTH_RULES: { key: string; label: Bi; above?: number; imaging?: boolean; dental?: boolean }[] = [
  { key: "over500-dental", label: bi("Over SAR 500 · all dental", "فوق 500 ر.س · وكل الأسنان"), above: 500, dental: true },
  { key: "over1000-imaging", label: bi("Over SAR 1,000 · all imaging", "فوق 1,000 ر.س · وكل الأشعة"), above: 1000, imaging: true },
  { key: "over1000", label: bi("Over SAR 1,000", "فوق 1,000 ر.س"), above: 1000 },
]
export const CLASS_OPTIONS: { key: string; label: Bi; classes: InsurerClass[] }[] = [
  { key: "all", label: bi("All classes", "كل الفئات"), classes: ["VIP", "A", "B", "C"] },
  { key: "abc", label: bi("Classes A, B and C", "الفئات A و B و C"), classes: ["A", "B", "C"] },
  { key: "bc", label: bi("Classes B and C", "الفئتين B و C"), classes: ["B", "C"] },
]
export const PRICING_OPTIONS: { key: string; label: Bi }[] = [
  { key: "less10", label: bi("Their price list less 10%", "قائمة أسعارهم ناقص 10%") },
  { key: "less15", label: bi("Their price list less 15%", "قائمة أسعارهم ناقص 15%") },
  { key: "fixed", label: bi("Fixed price list", "قائمة أسعار ثابتة") },
  { key: "monthly", label: bi("Monthly fee", "رسوم شهرية") },
]

/** Companies the party picker searches (the supplier / insurer registers, mocked). */
export type PartyCandidate = Party & {
  id: string
  mobile: string
  contactNationalId: string
  /** CCHI licence no. (insurers). */
  cchiLicence?: string
  /** Who signs for the company when it isn't the contact (insurers: the network director). */
  signatory?: { initials: string; name: Bi; role: Bi; mobile: string; nationalId: string; female?: boolean }
  /** Papers on file that New contract attaches (price list, accreditation; staff: SCFHS licence, offer letter). */
  papers?: BillDocument[]
  /** Staff: the clinic key they work in (Clinics core entity). */
  clinic?: string
}

/** A partner from the shared partner record (lib/mock/partners), with who they sign through. */
const fromOrg = (o: PartnerOrg, extra: Omit<PartyCandidate, keyof Party | "id"> & { contact?: Party["contact"] }): PartyCandidate => ({
  id: `co-${o.id}`,
  initials: o.initials,
  name: o.name,
  short: o.short,
  role: o.role,
  cr: o.cr,
  city: o.city,
  ref: o.id,
  ...extra,
})

export const PARTY_CANDIDATES: Record<ContractKind, PartyCandidate[]> = {
  // Employees come from the shared staff roster (staff-roster.ts · partyCandidates), never a Billing-only list.
  staff: [],
  partner: [
    fromOrg(PARTNER_ORGS.alborg, {
      contact: { name: bi("Majed Al-Ghamdi", "ماجد الغامدي"), role: bi("CEO", "الرئيس التنفيذي"), mobile: "+966 55 310 2290" },
      mobile: "+966 55 310 2290",
      contactNationalId: "1033829105",
    }),
    // Choose the partner lists Al Borg, Delta, Smile (as drawn). New contract · Partner (drawn): Delta Medical Labs, Rami Al-Sayed signs first, two papers.
    fromOrg(PARTNER_ORGS.deltalabs, {
      contact: { name: bi("Rami Al-Sayed", "رامي السيد"), role: bi("CEO", "الرئيس التنفيذي"), mobile: "+966 55 418 7702" },
      mobile: "+966 55 418 7702",
      contactNationalId: "1047721093",
      papers: [
        { id: "dl-price", kind: "priceList", title: bi("Delta price list 2027", "قائمة أسعار دلتا 2027"), file: "Delta-price-list-2027.xlsx", format: "XLSX", detail: bi("980 KB", "980 KB"), status: "valid", version: 1 },
        { id: "dl-cap", kind: "accreditation", title: bi("CAP accreditation", "اعتماد CAP"), file: "Delta-CAP-accreditation.pdf", format: "PDF", detail: bi("760 KB", "760 KB"), validTo: "2028-05-31", status: "valid", version: 1 },
      ],
    }),
    fromOrg(PARTNER_ORGS.smile, { mobile: "", contactNationalId: "" }),
    fromOrg(PARTNER_ORGS.gulfmed, {
      contact: { name: bi("Omar Haddad", "عمر حداد"), role: bi("Service manager", "مدير الصيانة"), mobile: "+966 50 220 4410" },
      mobile: "+966 50 220 4410",
      contactNationalId: "1061183027",
    }),
    {
      id: "co-radiology",
      initials: "RR",
      name: bi("Riyadh Radiology Center", "مركز الرياض للأشعة"),
      short: bi("Riyadh Radiology", "مركز الرياض للأشعة"),
      role: bi("Imaging", "الأشعة"),
      cr: "1010598841",
      city: bi("Riyadh", "الرياض"),
      contact: { name: bi("Dr. Huda Al-Shehri", "د. هدى الشهري"), role: bi("Medical director", "المديرة الطبية"), mobile: "+966 55 781 0043", female: true },
      mobile: "+966 55 781 0043",
      contactNationalId: "1052219874",
    },
  ],
  insurer: [
    {
      id: "ins-walaa",
      initials: "WL",
      name: bi("Walaa Cooperative Insurance", "ولاء للتأمين التعاوني"),
      short: bi("Walaa", "ولاء"),
      role: bi("Insurer", "شركة تأمين"),
      cr: "2050031105",
      cchiLicence: "44",
      city: bi("Al Khobar", "الخبر"),
      contact: { name: bi("Reem Al-Zahrani", "ريم الزهراني"), role: bi("Provider relations", "علاقات مقدمي الخدمة"), mobile: "+966 53 640 1187", female: true },
      // As drawn, Walaa's signatory shares the contact's mobile (reported).
      signatory: { initials: "KM", name: bi("Khalid Al-Mansour", "خالد المنصور"), role: bi("Network director", "مدير الشبكة الطبية"), mobile: "+966 53 640 1187", nationalId: "1050331877" },
      mobile: "+966 53 640 1187",
      contactNationalId: "1058812406",
    },
    {
      id: "ins-wataniya",
      initials: "WT",
      name: bi("Wataniya Insurance", "الوطنية للتأمين"),
      short: bi("Wataniya", "الوطنية"),
      role: bi("Insurer", "شركة تأمين"),
      cr: "4030177702",
      cchiLicence: "31",
      city: bi("Jeddah", "جدة"),
      mobile: "",
      contactNationalId: "",
    },
    {
      id: "ins-gig",
      initials: "GS",
      name: bi("GIG Saudi", "جي آي جي السعودية"),
      short: bi("GIG", "جي آي جي"),
      role: bi("Insurer", "شركة تأمين"),
      cr: "1010223310",
      cchiLicence: "32",
      city: bi("Riyadh", "الرياض"),
      contact: { name: bi("Khalid Al-Zahrani", "خالد الزهراني"), role: bi("Provider relations", "علاقات مقدمي الخدمة"), mobile: "+966 11 418 2200" },
      signatory: { initials: "SO", name: bi("Saad Al-Otaibi", "سعد العتيبي"), role: bi("Network director", "مدير الشبكة الطبية"), mobile: "+966 11 418 2299", nationalId: "1039920113" },
      mobile: "+966 11 418 2200",
      contactNationalId: "1044210935",
    },
  ],
}

/* ------------------------------------------------------------------ v12.1 · receipts and the patient statement */

/** Receipt number of a payment (Reprint receipt, Cancel a payment): one per payment, stable for the invoice. */
export const receiptNo = (invoiceNo: string, index: number) => `R-OLY-1${invoiceNo.slice(-4)}${index}`

/**
 * A settled document from before this list's month, kept for the Patient statement (Billing › Patient statement):
 * the invoice, the insurer's share and the patient's payment, in that order. They aren't in the Invoices list (it shows
 * this month), so they don't link anywhere.
 */
export type StatementEntry = {
  at: string
  doc: string
  kind: "invoice" | "insurer" | "payment"
  what: Bi
  charged?: number
  credited?: number
  detail: Bi
}
export const STATEMENT_HISTORY: Partial<Record<PatientKey, { since: string; entries: StatementEntry[] }>> = {
  shammari: {
    since: "2025-09-14",
    entries: [
      { at: "2025-09-14T10:00", doc: "INV-2509-0331", kind: "invoice", what: bi("Follow-up visit · Dr. Sami Al-Otaibi", "زيارة متابعة · د. سامي العتيبي"), charged: 650, detail: bi("ZATCA reported", "مرفوعة للهيئة") },
      { at: "2025-09-14T10:01", doc: "CLM-2509-0207", kind: "insurer", what: bi("Bupa share · 80%", "حصة بوبا · ⁦80%⁩"), credited: 520, detail: bi("Paid 30 Sep", "انصرفت 30 سبتمبر") },
      { at: "2025-09-14T10:02", doc: "R-OLY-112540", kind: "payment", what: bi("Patient payment", "دفعة المريض"), credited: 130, detail: bi("Cash · Noura Al-Harbi", "كاش · نورة الحربي") },
      { at: "2026-11-02T09:00", doc: "INV-2611-0118", kind: "invoice", what: bi("CBC + lipid panel · Lab", "صورة دم + دهون · المختبر"), charged: 1100, detail: bi("ZATCA reported", "مرفوعة للهيئة") },
      { at: "2026-11-02T09:01", doc: "CLM-2611-0055", kind: "insurer", what: bi("Bupa share · 80%", "حصة بوبا · ⁦80%⁩"), credited: 880, detail: bi("Paid 18 Nov", "انصرفت 18 نوفمبر") },
      { at: "2026-11-02T09:02", doc: "R-OLY-117802", kind: "payment", what: bi("Patient payment", "دفعة المريض"), credited: 220, detail: bi("mada · Lama Al-Otaibi", "مدى · لمى العتيبي") },
    ],
  },
}
