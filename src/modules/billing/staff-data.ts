import type { Bi } from "@/lib/mock/bi"
import { formatDate } from "@/i18n/dates"
import type { BillDocument, BillUserKey, Clause, Contract, ContractTemplate, Signer, SignerStatus } from "./data"
import { clinicName } from "@/modules/clinics/data"

/** v15.2: the department reads the Clinics seed's name (the clinic · branch city). */
const PEDS_RIYADH: Bi = { en: `${clinicName("peds").en} · Riyadh`, ar: `${clinicName("peds").ar} · الرياض` }

/*
 * v13.4 · Employee (staff) contracts are back in Billing (design file 4 › Billing): the employment templates, their
 * clause text and blanks, the three drawn staff contracts and the count behind them. HR (Nora Al-Fahad) drafts staff
 * contracts and owns these templates. Kept apart from the partner and insurer data so the whole set can move to an HR
 * module later; data.ts only splices these in.
 */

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

/** Staff contracts beyond the drawn rows (38 in all: 3 drawn + 35). */
export const OTHER_STAFF_CONTRACTS = 35

/** Job titles HR offers (the HR job catalogue once it exists). */
export const JOB_TITLES: Bi[] = [
  bi("Consultant pediatrician", "استشارية أطفال"),
  bi("Pediatrics specialist", "أخصائية أطفال"),
  bi("Consultant cardiologist", "استشاري قلب"),
  bi("Ophthalmologist", "طبيبة عيون"),
  bi("Specialist dermatologist", "أخصائية جلدية"),
  bi("General practitioner", "طبيب عام"),
  bi("Staff nurse", "ممرضة"),
  bi("Home-care nurse", "ممرضة رعاية منزلية"),
  bi("Physiotherapist", "أخصائي علاج طبيعي"),
  bi("Phlebotomist", "أخصائية سحب دم"),
  bi("Lab technician", "فني مختبر"),
  bi("Locum dentist", "طبيب أسنان متعاقد"),
]

/** New contract · Staff checklist: the optional clauses (the last one starts unticked, as drawn). */
export const STAFF_CLAUSES: Clause[] = [
  { key: "pdpl", title: bi("Patient data protection (PDPL)", "حماية بيانات المرضى (نظام حماية البيانات)"), text: bi("", "") },
  { key: "confidentiality", title: bi("Confidentiality", "السرية"), text: bi("", "") },
  { key: "licenceValid", title: bi("Valid SCFHS licence required", "لازم رخصة هيئة سارية"), text: bi("", "") },
  { key: "malpractice", title: bi("Malpractice insurance paid by us", "تأمين الأخطاء الطبية علينا"), text: bi("", "") },
  { key: "noPrivate", title: bi("No private practice outside the center", "ما فيه عيادة خاصة برا المركز"), text: bi("", "") },
]
/** Optional staff clauses that start unticked. */
export const STAFF_CLAUSES_OFF = ["noPrivate"]

/* ------------------------------------------------------------------ templates */

const STAFF_CORE = [
  bi("The job", "الوظيفة"),
  bi("Pay and benefits", "الراتب والمزايا"),
  bi("Hours and leave", "الدوام والإجازات"),
  bi("Probation", "فترة التجربة"),
  bi("Confidentiality and patient data", "السرية وبيانات المرضى"),
  bi("Ending the contract", "إنهاء العقد"),
]
const STAFF_PH = ["{employee_name}", "{national_id}", "{job_title}", "{clinic}", "{basic_salary}", "{start_date}"]

/** Template editor · "Insert a blank" for staff templates (New contract · Staff fills them). */
export const STAFF_INSERTABLE = ["{employee_name}", "{job_title}", "{basic_salary}", "{housing}", "{transport}", "{start_date}", "{probation_days}"]

/** Clause text as written in the published staff templates (keyed by the English title). */
export const STAFF_TEMPLATE_TEXTS: Record<string, Bi> = {
  "The job": bi("{employee_name} works as {job_title} at {clinic}, reporting to the medical director.", "يشتغل {employee_name} {job_title} في {clinic}، ويرجع للمدير الطبي."),
  "Pay and benefits": bi(
    "The basic salary is {basic_salary} a month, plus {housing} for housing and {transport} for transport, paid by the 27th.",
    "الراتب الأساسي {basic_salary} بالشهر، مع بدل سكن {housing} ومواصلات {transport}، وينزل قبل يوم 27."
  ),
  "Hours and leave": bi("48 hours a week, Sunday to Thursday, with 30 days of annual leave and the official holidays.", "48 ساعة بالأسبوع من الأحد للخميس، مع 30 يوم إجازة سنوية والإجازات الرسمية."),
  Probation: bi("A probation of {probation_days} days from {start_date}; either side can end the contract during it.", "فترة تجربة {probation_days} يوم من {start_date}، ويقدر أي طرف ينهي العقد خلالها."),
  "Confidentiality and patient data": bi(
    "Keeps patient information private under the PDPL and the center's policies, during and after the contract.",
    "يحافظ على سرية بيانات المرضى حسب نظام حماية البيانات الشخصية وسياسات المجمع، خلال العقد وبعده."
  ),
  "Ending the contract": bi("60 days' written notice from either side, as the Labor Law sets out.", "إشعار كتابي قبل 60 يوم من أي طرف، حسب نظام العمل."),
  "Sessions and fees": bi("{employee_name} covers the sessions agreed each month, paid per session by the 27th.", "يغطي {employee_name} الجلسات المتفق عليها كل شهر، وتنصرف أتعاب كل جلسة قبل يوم 27."),
  "Licence and insurance": bi("Keeps the SCFHS licence valid; the center pays the malpractice insurance.", "يحافظ على رخصة الهيئة سارية، والمجمع يتحمل تأمين الأخطاء الطبية."),
}

const SAUDI_LABOR = bi("Saudi Labor Law template", "نموذج نظام العمل السعودي")

/** The 3 employment templates (Templates · Staff · 3), all published and edited by Nora Al-Fahad (HR). */
export const STAFF_TEMPLATES: ContractTemplate[] = [
  {
    id: "staff-doctors",
    kind: "staff",
    name: bi("Employment · doctors", "عقد عمل · الأطباء"),
    basis: SAUDI_LABOR,
    clauses: STAFF_CORE,
    placeholders: STAFF_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 14,
    versions: [
      { version: 4, status: "published", at: "2026-11-03", by: "nora" },
      { version: 3, status: "archived", at: "2025-09-10", by: "nora", signedOn: 9 },
      { version: 2, status: "archived", at: "2025-03-01", by: "nora" },
    ],
  },
  {
    id: "staff-nurses",
    kind: "staff",
    name: bi("Employment · nurses and technicians", "عقد عمل · التمريض والفنيين"),
    basis: SAUDI_LABOR,
    clauses: STAFF_CORE,
    placeholders: STAFF_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 22,
    versions: [
      { version: 3, status: "published", at: "2026-09-12", by: "nora" },
      { version: 2, status: "archived", at: "2025-06-01", by: "nora", signedOn: 17 },
    ],
  },
  {
    id: "staff-locum",
    kind: "staff",
    name: bi("Locum doctor", "تعاقد مؤقت · طبيب"),
    basis: SAUDI_LABOR,
    clauses: [
      bi("The job", "الوظيفة"),
      bi("Sessions and fees", "الجلسات والأتعاب"),
      bi("Licence and insurance", "الرخصة والتأمين"),
      bi("Confidentiality and patient data", "السرية وبيانات المرضى"),
      bi("Ending the contract", "إنهاء العقد"),
    ],
    placeholders: STAFF_PH,
    languages: "both",
    firstSigner: "party",
    usedIn: 4,
    versions: [
      { version: 2, status: "published", at: "2026-07-30", by: "nora" },
      { version: 1, status: "archived", at: "2025-11-15", by: "nora", signedOn: 3 },
    ],
    locum: true,
  },
]

/* ------------------------------------------------------------------ the drawn staff contracts */

/** Data.ts helpers the staff contracts are built with (passed in, so this file has no runtime import of data.ts). */
export type SignerKit = {
  centerSigner: (key: BillUserKey, order: number, status?: SignerStatus, signedAt?: string) => Signer
  signedBy: (s: Omit<Signer, "order" | "method" | "status">, order: number, at: string) => Signer
  signatory: BillUserKey
}

const LAMA = { initials: "LS", name: bi("Dr. Lama Al-Saud", "د. لمى آل سعود"), mobile: "+966 55 870 3417", nationalId: "1048213417" }

/** SCFHS licence and the signed offer letter on Dr. Lama's file (Attached, and New contract · Staff › Papers). */
export const LAMA_PAPERS: BillDocument[] = [
  { id: "031-offer", kind: "offerLetter", title: bi("Signed offer letter", "خطاب العرض الموقّع"), file: "Offer-letter-Lama.pdf", format: "PDF", pages: 2, detail: bi("2 pages", "صفحتين"), status: "valid", version: 1 },
  { id: "031-scfhs", kind: "licence", title: bi("SCFHS licence", "رخصة الهيئة"), file: "SCFHS-22RM0417.pdf", format: "PDF", validTo: "2028-06-30", status: "valid", version: 1 },
]

/**
 * CTR-26-031 Dr. Lama Al-Saud (top of the list, waiting for your signature), CTR-26-027 Hanan Al-Otaibi (after Nahdi)
 * and CTR-25-071 Dr. Ahmed Zaki (last), as drawn.
 */
export function staffContracts({ centerSigner, signedBy, signatory }: SignerKit): { lama: Contract; hanan: Contract; zaki: Contract } {
  const faisal = (order: number, status: SignerStatus, at?: string) => centerSigner("faisal", order, status, at)
  const lama: Contract = {
    no: "CTR-26-031",
    kind: "staff",
    kindDetail: bi("employment", "عقد عمل"),
    party: {
      kind: "employee",
      initials: LAMA.initials,
      name: LAMA.name,
      short: bi("Dr. Lama", "د. لمى"),
      female: true,
      role: bi("Consultant pediatrician", "استشارية أطفال"),
      nationalId: LAMA.nationalId,
      licence: { no: "22RM0417", validTo: "2028-06-30" },
      ref: "saud",
    },
    template: "staff-doctors",
    templateVersion: 4,
    version: 2,
    draftedAt: "2026-11-18",
    draftedBy: "nora",
    department: PEDS_RIYADH,
    start: "2026-12-01",
    end: "2028-11-30",
    autoRenew: true,
    noticeDays: 60,
    terms: {
      staff: {
        employment: "full",
        jobTitle: bi("Consultant pediatrician", "استشارية أطفال"),
        clinic: "peds",
        gosi: true,
        basic: 30000,
        housing: 7500,
        transport: 3000,
        allowances: [{ label: bi("on-call", "مناوبات"), amount: 1500 }],
        probationDays: 90,
        hoursPerWeek: 48,
        leaveDays: 30,
        payDay: 27,
      },
    },
    clauses: [
      { key: "job", title: bi("The job", "الوظيفة"), text: bi("Consultant pediatrician at the Pediatrics clinic, Riyadh branch, reporting to the medical director.", "استشارية أطفال في عيادة الأطفال بفرع الرياض، وترجع للمدير الطبي.") },
      {
        key: "term",
        title: bi("Term", "المدة"),
        text: fromDay("2026-12-01", (d) => `2 years from ${d}, with a 90-day probation. Renews for the same term unless either side gives notice.`, (d) => `سنتين من ${d}، وفترة تجربة 90 يوم. يتجدد لنفس المدة إلا إذا أشعر أحد الطرفين.`),
      },
      {
        key: "pay",
        title: bi("Pay", "الراتب"),
        text: bi(
          "SAR 42,000 a month: basic 30,000, housing 7,500, transport 3,000 and on-call 1,500. Paid on the 27th.",
          "42,000 ر.س بالشهر: أساسي 30,000 وسكن 7,500 ونقل 3,000 ومناوبات 1,500. ينصرف يوم 27."
        ),
      },
      { key: "hours", title: bi("Hours and leave", "الدوام والإجازات"), text: bi("48 hours a week, 30 days of annual leave and the official holidays.", "48 ساعة بالأسبوع، و30 يوم إجازة سنوية مع الإجازات الرسمية.") },
      { key: "pdpl", title: bi("Patient data", "بيانات المرضى"), text: bi("Keeps patient information private under the PDPL and the center's policies.", "تحافظ على سرية بيانات المرضى حسب نظام حماية البيانات الشخصية وسياسات المجمع.") },
      { key: "end", title: bi("Ending the contract", "إنهاء العقد"), text: bi("60 days' written notice from either side, as the Labor Law sets out.", "إشعار كتابي قبل 60 يوم من أي طرف، حسب نظام العمل.") },
    ],
    // Attached lists the licence first (as drawn).
    files: [LAMA_PAPERS[1], LAMA_PAPERS[0]],
    signers: [
      signedBy({ initials: LAMA.initials, name: LAMA.name, role: bi("Employee", "الموظفة"), female: true, side: "party", mobile: LAMA.mobile, nationalId: LAMA.nationalId }, 1, "2026-11-20T09:14"),
      centerSigner(signatory, 2),
    ],
    sent: true,
    sentAt: "2026-11-18",
    locked: false,
    pages: 4,
    verifyCode: "CTR-7KQ2",
    events: [
      { at: "2026-11-18", text: bi("Drafted by Nora Al-Fahad", "كتبته نورة الفهد") },
      { at: "2026-11-18", text: bi("Sent to Dr. Lama by SMS", "انرسل لـ د. لمى برسالة") },
      { at: "2026-11-19", text: bi("Opened by Dr. Lama", "فتحته د. لمى") },
      { at: "2026-11-20", text: bi("Signed by Dr. Lama with Nafath", "وقّعته د. لمى عبر نفاذ") },
    ],
  }
  const hanan: Contract = {
    no: "CTR-26-027",
    kind: "staff",
    kindDetail: bi("employment", "عقد عمل"),
    party: {
      kind: "employee",
      initials: "HO",
      name: bi("Hanan Al-Otaibi", "حنان العتيبي"),
      short: bi("Hanan", "حنان"),
      female: true,
      role: bi("Phlebotomist", "أخصائية سحب دم"),
      nationalId: "1090472216",
      licence: { no: "23RL1182", validTo: "2027-10-31" },
    },
    template: "staff-nurses",
    templateVersion: 3,
    version: 1,
    draftedAt: "2026-10-20",
    draftedBy: "nora",
    department: bi("Lab · Riyadh", "المختبر · الرياض"),
    start: "2026-11-01",
    end: "2027-10-31",
    autoRenew: true,
    noticeDays: 60,
    terms: { staff: { employment: "full", gosi: true, basic: 7000, housing: 1750, transport: 700, allowances: [], probationDays: 90, hoursPerWeek: 48, leaveDays: 21, payDay: 27 } },
    clauses: [],
    files: [],
    signers: [
      signedBy({ initials: "HO", name: bi("Hanan Al-Otaibi", "حنان العتيبي"), role: bi("Employee", "الموظفة"), female: true, side: "party", mobile: "+966 54 771 2216", nationalId: "1090472216" }, 1, "2026-10-22T10:10"),
      faisal(2, "signed", "2026-10-22T14:45"),
    ],
    sent: true,
    locked: true,
    pages: 4,
    verifyCode: "CTR-5HN1",
    events: [],
  }
  const zaki: Contract = {
    no: "CTR-25-071",
    kind: "staff",
    kindDetail: bi("employment", "عقد عمل"),
    party: {
      kind: "employee",
      initials: "AZ",
      name: bi("Dr. Ahmed Zaki", "د. أحمد زكي"),
      short: bi("Dr. Ahmed", "د. أحمد"),
      role: bi("Consultant pediatrician", "استشاري أطفال"),
      nationalId: "2381920571",
      licence: { no: "19RM2210", validTo: "2027-02-28" },
      ref: "zaki",
    },
    template: "staff-doctors",
    templateVersion: 3,
    version: 1,
    draftedAt: "2025-02-10",
    draftedBy: "nora",
    department: PEDS_RIYADH,
    start: "2025-03-01",
    end: "2027-02-28",
    autoRenew: true,
    noticeDays: 60,
    terms: {
      staff: { employment: "full", gosi: true, basic: 28000, housing: 7000, transport: 3000, allowances: [{ label: bi("on-call", "مناوبات"), amount: 1500 }], probationDays: 90, hoursPerWeek: 48, leaveDays: 30, payDay: 27 },
    },
    clauses: [],
    files: [],
    signers: [
      signedBy({ initials: "AZ", name: bi("Dr. Ahmed Zaki", "د. أحمد زكي"), role: bi("Employee", "الموظف"), side: "party", mobile: "+966 50 812 0571", nationalId: "2381920571" }, 1, "2025-02-14T09:00"),
      faisal(2, "signed", "2025-02-15T10:20"),
    ],
    sent: true,
    locked: true,
    pages: 4,
    verifyCode: "CTR-6ZK9",
    events: [],
  }
  return { lama, hanan, zaki }
}

/* ------------------------------------------------------------------ older staff contracts (archive) */

const FIRST = ["Ahmed", "Faisal", "Mohammed", "Abdullah", "Saud", "Turki", "Nawaf", "Bandar", "Majed", "Hassan", "Ali", "Khalid"]
const FIRST_AR = ["أحمد", "فيصل", "محمد", "عبدالله", "سعود", "تركي", "نواف", "بندر", "ماجد", "حسن", "علي", "خالد"]
const FIRST_F = ["Noura", "Sara", "Reem", "Hessa", "Lama", "Dalal", "Abeer", "Hind"]
const FIRST_F_AR = ["نورة", "سارة", "ريم", "حصة", "لمى", "دلال", "عبير", "هند"]
const LAST = ["Al-Qahtani", "Al-Otaibi", "Al-Shammari", "Al-Ghamdi", "Al-Zahrani", "Al-Dossary", "Al-Mutairi", "Al-Harthi", "Al-Anazi", "Al-Subaie", "Al-Shehri", "Al-Juhani"]
const LAST_AR = ["القحطاني", "العتيبي", "الشمري", "الغامدي", "الزهراني", "الدوسري", "المطيري", "الحارثي", "العنزي", "السبيعي", "الشهري", "الجهني"]
const JOBS: [Bi, Bi][] = [
  [bi("Staff nurse", "ممرض"), bi("Staff nurse", "ممرضة")],
  [bi("Specialist dentist", "أخصائي أسنان"), bi("Specialist dentist", "أخصائية أسنان")],
  [bi("Lab technician", "فني مختبر"), bi("Lab technician", "فنية مختبر")],
  [bi("General practitioner", "طبيب عام"), bi("General practitioner", "طبيبة عامة")],
  [bi("Receptionist", "موظف استقبال"), bi("Receptionist", "موظفة استقبال")],
  [bi("Pharmacist", "صيدلي"), bi("Pharmacist", "صيدلانية")],
  [bi("Radiology technician", "فني أشعة"), bi("Radiology technician", "فنية أشعة")],
]
const pad = (n: number, w: number) => String(n).padStart(w, "0")

/** An older employee for the archive rows: name, job, national ID and SCFHS licence, deterministic by index. */
export function archiveEmployee(i: number): Contract["party"] {
  const female = i % 3 === 1
  const f = female ? FIRST_F[i % FIRST_F.length] : FIRST[i % FIRST.length]
  const fAr = female ? FIRST_F_AR[i % FIRST_F_AR.length] : FIRST_AR[i % FIRST_AR.length]
  const l = LAST[(i * 5) % LAST.length]
  const lAr = LAST_AR[(i * 5) % LAST_AR.length]
  const job = JOBS[i % JOBS.length][female ? 1 : 0]
  return {
    kind: "employee",
    initials: `${f[0]}${l.replace(/^Al-/, "")[0]}`.toUpperCase(),
    name: bi(`${f} ${l}`, `${fAr} ${lAr}`),
    role: job,
    female,
    nationalId: `10${pad(48213000 + i * 7919, 8)}`,
    licence: { no: `2${i % 6}R${pad(1000 + i * 37, 4)}`, validTo: "2028-06-30" },
  }
}
