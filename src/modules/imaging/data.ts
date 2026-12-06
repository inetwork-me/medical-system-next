import type { Bi } from "@/lib/mock/bi"
import type {
  CatalogExam,
  ExamStatus,
  FindingFlag,
  ImagingExam,
  ImagingOrder,
  ImgEvent,
  ImgPatient,
  Modality,
  ReportSection,
  Scanner,
  Series,
  StructuredReport,
} from "./types"

/* Imaging sample data (Figma file 3 · page "Imaging"). The demo day is Thu 19 Nov 2026, 11:24. */

export const B = (en: string, ar: string): Bi => ({ en, ar })

export const IMG_TODAY = "2026-11-19"
export const IMG_NOW = `${IMG_TODAY}T11:24`
const T = (hm: string) => `${IMG_TODAY}T${hm}`

const minsOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16))
export const timeOf = (iso: string) => iso.slice(11, 16)
/** Whole minutes from a to b (b defaults to the demo clock). */
export const minsBetween = (a: string, b: string = IMG_NOW) => minsOf(b) - minsOf(a) + (a.slice(0, 10) === b.slice(0, 10) ? 0 : 24 * 60)
export function addMins(iso: string, m: number) {
  const t = Math.max(0, Math.min(23 * 60 + 59, minsOf(iso) + m))
  return `${iso.slice(0, 11)}${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`
}
/** Critical findings must be phoned in within 30 minutes of being found. */
export const CRITICAL_CALL_MIN = 30
/** Contrast needs a kidney test from the last 3 months. */
export const KIDNEY_TEST_DAYS = 90

/** The radiology letterhead on the printed report. */
export const IMG_FACILITY = {
  name: B("Al Noor Medical Center · Radiology", "مركز النور الطبي · الأشعة"),
  line: B("CBAHI accredited · Riyadh", "معتمد من سباهي · الرياض"),
  phone: "+966 11 400 2200",
  verifyUrl: "alnoor.sa/verify",
} as const

/* ------------------------------------------------------------------ modalities */

export const MODALITY: Record<Modality, { name: Bi; short: Bi; type: Bi }> = {
  xr: { name: B("X-ray", "أشعة سينية"), short: B("X-ray", "أشعة"), type: B("X-ray", "أشعة عادية") },
  ct: { name: B("CT", "مقطعية"), short: B("CT", "مقطعية"), type: B("CT", "مقطعية") },
  mr: { name: B("MRI", "رنين مغناطيسي"), short: B("MRI", "رنين"), type: B("MRI", "رنين") },
  us: { name: B("Ultrasound", "سونار"), short: B("Ultrasound", "سونار"), type: B("Ultrasound", "سونار") },
  mg: { name: B("Mammogram", "ماموجرام"), short: B("Mammography", "ماموجرام"), type: B("Mammogram", "ماموجرام") },
  dx: { name: B("DEXA", "قياس كثافة العظم"), short: B("DEXA", "كثافة العظم"), type: B("DEXA", "كثافة العظم") },
  fl: { name: B("Fluoroscopy", "تنظير بالأشعة"), short: B("Fluoroscopy", "أشعة بالصبغة"), type: B("Fluoroscopy", "أشعة بالصبغة") },
  nm: { name: B("Nuclear / PET", "طب نووي"), short: B("Nuclear", "طب نووي"), type: B("Nuclear", "طب نووي") },
}

/* ------------------------------------------------------------------ staff */

export type ImgStaff = { key: string; name: Bi; title: Bi; radiologist?: boolean }
export const IMG_STAFF: ImgStaff[] = [
  { key: "hanan", name: B("Hanan Al-Otaibi", "حنان العتيبي"), title: B("CT technologist", "أخصائية أشعة مقطعية") },
  { key: "ali", name: B("Ali Hassan", "علي حسن"), title: B("Radiology technologist", "فني أشعة") },
  { key: "dana", name: B("Dana Al-Ghamdi", "دانة الغامدي"), title: B("MRI technologist", "أخصائية رنين") },
  { key: "rana", name: B("Dr. Rana Al-Harbi", "د. رنا الحربي"), title: B("Consultant radiologist", "استشارية أشعة"), radiologist: true },
  { key: "yasser", name: B("Dr. Yasser Al-Qarni", "د. ياسر القرني"), title: B("Radiology resident", "طبيب مقيم أشعة"), radiologist: true },
]
export const staffOf = (key: string) => IMG_STAFF.find((s) => s.key === key)
export const TECHNOLOGISTS = IMG_STAFF.filter((s) => !s.radiologist)
/** The signed-in radiologist in the demo (signs and logs calls). */
export const SIGNER = "rana"
/** Who checks patients in at imaging reception in the sample. */
export const RECEPTION = "hanan"

/* ------------------------------------------------------------------ scanners */

export const SCANNERS: Scanner[] = [
  { id: "CT-1", modality: "ct", model: "SOMATOM", room: B("CT room 1", "غرفة المقطعية 1"), status: "busy" },
  { id: "CT-2", modality: "ct", model: "Revolution", room: B("CT room 2", "غرفة المقطعية 2"), status: "ready" },
  { id: "MRI-1", modality: "mr", model: "MAGNETOM 1.5T", room: B("MRI room 1", "غرفة الرنين 1"), status: "busy", strength: "1.5T" },
  { id: "MRI-2", modality: "mr", model: "Vida 3T", room: B("MRI room 2", "غرفة الرنين 2"), status: "ready", strength: "3T" },
  { id: "XR-1", modality: "xr", model: "Ysio Max", room: B("X-ray room", "غرفة الأشعة"), status: "ready" },
  { id: "US-1", modality: "us", model: "LOGIQ E10", room: B("Ultrasound room", "غرفة السونار"), status: "cleaning" },
  { id: "MG-1", modality: "mg", model: "Mammomat", room: B("Mammography room", "غرفة الماموجرام"), status: "down" },
  { id: "PARTNER", modality: "ct", model: "Al Borg Imaging", room: B("Partner centre", "مركز شريك"), status: "ready", partner: true },
]
export const scannerOf = (id: string) => SCANNERS.find((s) => s.id === id)
/** Modalities the partner centre takes (nuclear, DEXA and fluoroscopy are only done there). */
export const PARTNER_MODALITIES: Modality[] = ["ct", "mr", "nm", "dx", "fl"]
/** Rooms without a scanner here send the exam to the partner centre. */
export const scannersFor = (m: Modality) => SCANNERS.filter((s) => !s.partner && s.modality === m)

/** "Scanners today" table: who's on each scanner now (the scanner's own clock, from the modality worklist). */
export const SCANNER_TODAY: Record<string, { patient?: Bi; started?: string; ends?: string; next?: string }> = {
  "CT-1": { patient: B("Abdullah Al-Shammari", "عبدالله الشمري"), started: T("10:14"), ends: T("10:30") },
  "CT-2": { next: T("10:40") },
  "MRI-1": { patient: B("Sara Ahmed", "سارة أحمد"), started: T("10:20"), ends: T("11:00") },
  "MRI-2": { next: T("11:30") },
  "XR-1": { patient: B("Lina Haddad", "لينا حداد"), started: T("10:02"), ends: T("10:09") },
  "US-1": { patient: B("Reem Al-Mutairi", "ريم المطيري"), started: T("10:35") },
  "MG-1": {},
}

/* ------------------------------------------------------------------ catalog */

const C = (
  code: string,
  nameEn: string,
  nameAr: string,
  modality: Modality,
  bodyPart: Bi,
  price: number,
  extra: Partial<CatalogExam> = {}
): CatalogExam => ({
  code,
  nameEn,
  nameAr,
  modality,
  bodyPart,
  contrast: false,
  slotMin: modality === "mr" ? 30 : modality === "ct" ? 15 : 10,
  position: B("Lying on the back", "مستلقي على الظهر"),
  needsSafetyForm: modality === "mr",
  routineReportH: 24,
  statReportH: 1,
  price,
  sbsCode: `${code.startsWith("MR") ? "665" : code.startsWith("CT") ? "564" : "580"}${code.slice(-2)}-00-10`,
  template: `${modality}-${code.slice(-3)}`,
  prep: B("None", "ما يحتاج"),
  prepTone: "none",
  active: true,
  groups: [
    { group: "adults", sex: "both", from: 18 },
    { group: "children", sex: "both", from: 1, to: 17 },
  ],
  ...extra,
})

const SAFETY = { prep: B("Safety form", "نموذج السلامة"), prepTone: "safety" as const }

/** The 10 catalog rows from the design first, then the other exams today's orders use. */
export const BASE_CATALOG: CatalogExam[] = [
  C("XR-101", "X-ray chest", "أشعة صدر", "xr", B("Chest", "الصدر"), 120, { routineReportH: 2, position: B("Standing", "واقف"), template: "xr-chest" }),
  C("CT-201", "CT brain", "مقطعية للدماغ", "ct", B("Brain", "الدماغ"), 650, { routineReportH: 1, template: "ct-head" }),
  C("CT-240", "CT abdomen with contrast", "مقطعية للبطن بالصبغة", "ct", B("Abdomen", "البطن"), 1100, {
    contrast: true,
    routineReportH: 4,
    prep: B("Fast 4 h · kidney test", "صيام 4 ساعات · تحليل كلى"),
    prepTone: "prep",
    template: "ct-abdomen",
  }),
  C("MR-301", "MRI brain", "رنين للدماغ", "mr", B("Brain", "الدماغ"), 1400, { ...SAFETY, template: "mr-brain" }),
  C("MR-330", "MRI knee", "رنين للركبة", "mr", B("Knee", "الركبة"), 1200, { ...SAFETY, template: "msk-knee" }),
  C("US-401", "Ultrasound abdomen", "سونار بطن", "us", B("Abdomen", "البطن"), 350, { routineReportH: 2, prep: B("Fast 6 h", "صيام 6 ساعات"), prepTone: "prep", template: "us-abdomen" }),
  C("MG-501", "Mammogram · both sides", "ماموجرام · الجهتين", "mg", B("Breasts", "الثدي"), 450, {
    prep: B("No deodorant", "بدون مزيل عرق"),
    prepTone: "prep",
    position: B("Standing", "واقفة"),
    template: "mg-screen",
    groups: [{ group: "adults", sex: "female", from: 40 }],
  }),
  C("DX-601", "DEXA · spine and hip", "كثافة العظم · الفقرات والورك", "dx", B("Spine and hip", "الفقرات والورك"), 400, { prep: B("No calcium for 24 h", "بدون كالسيوم 24 ساعة"), prepTone: "prep", template: "dx-bmd" }),
  C("FL-701", "Barium swallow", "بلع الباريوم", "fl", B("Oesophagus", "المريء"), 600, { contrast: true, prep: B("Fast 6 h", "صيام 6 ساعات"), prepTone: "prep", position: B("Standing", "واقف"), template: "fl-swallow" }),
  C("NM-801", "Bone scan", "مسح العظام", "nm", B("Whole body", "الجسم كامل"), 1800, { prep: B("Drink plenty of water", "اشرب موية كثير"), prepTone: "prep", active: false, slotMin: 45, template: "nm-bone" }),
  // Used by today's orders.
  C("CT-210", "CT neck", "مقطعية للرقبة", "ct", B("Neck", "الرقبة"), 600, { routineReportH: 1, template: "ct-neck" }),
  C("CT-220", "CT chest", "مقطعية للصدر", "ct", B("Chest", "الصدر"), 750, { routineReportH: 4, template: "ct-chest-trauma" }),
  C("CT-221", "CT chest with contrast", "مقطعية للصدر بالصبغة", "ct", B("Chest", "الصدر"), 950, {
    contrast: true,
    routineReportH: 4,
    prep: B("Fast 4 h · kidney test", "صيام 4 ساعات · تحليل كلى"),
    prepTone: "prep",
    template: "ct-chest",
  }),
  C("CT-205", "CT sinuses", "مقطعية للجيوب الأنفية", "ct", B("Sinuses", "الجيوب الأنفية"), 550, { routineReportH: 4, template: "ct-sinus" }),
  C("XR-110", "X-ray abdomen", "أشعة بطن", "xr", B("Abdomen", "البطن"), 120, { routineReportH: 2, template: "xr-abdomen" }),
  C("XR-131", "X-ray left wrist", "أشعة الرسغ الأيسر", "xr", B("Wrist", "الرسغ"), 150, { routineReportH: 2, position: B("Sitting", "جالس"), template: "xr-msk" }),
  C("XR-140", "X-ray left ankle", "أشعة الكاحل الأيسر", "xr", B("Ankle", "الكاحل"), 150, { routineReportH: 2, template: "xr-msk" }),
  C("MR-340", "MRI lumbar spine", "رنين للفقرات القطنية", "mr", B("Lumbar spine", "الفقرات القطنية"), 1300, { ...SAFETY, slotMin: 40, template: "mr-spine" }),
  C("US-410", "Ultrasound hips", "سونار مفصل الورك", "us", B("Hips", "الورك"), 300, { routineReportH: 2, template: "us-hips" }),
  C("US-420", "Ultrasound kidneys", "سونار كلى", "us", B("Kidneys", "الكلى"), 300, { routineReportH: 2, template: "us-kidney" }),
  C("US-430", "Ultrasound pelvis", "سونار حوض", "us", B("Pelvis", "الحوض"), 350, {
    routineReportH: 2,
    prep: B("Full bladder · 1 L water an hour before", "مثانة مليانة · لتر موية قبلها بساعة"),
    prepTone: "prep",
    template: "us-pelvis",
  }),
]
/** The catalog has 94 exams (the design lists the first 10; the rest load with Show more). */
export const CATALOG_TOTAL = 94
export const CATALOG_TYPES = 8

export const REPORT_TEMPLATES: { id: string; name: Bi; sections: { key: string; name: Bi; normal: Bi }[] }[] = [
  {
    id: "ct-chest-trauma",
    name: B("CT chest · trauma", "مقطعية صدر · إصابات"),
    sections: [
      { key: "lungs", name: B("Lungs", "الرئة"), normal: B("Clear", "صافية") },
      { key: "pleura", name: B("Pleura", "غشاء الرئة"), normal: B("None", "ما فيه") },
      { key: "heart", name: B("Heart and vessels", "القلب والأوعية"), normal: B("Normal", "طبيعي") },
      { key: "bones", name: B("Bones", "العظام"), normal: B("No fracture", "ما فيه كسر") },
    ],
  },
  { id: "msk-shoulder", name: B("MSK · shoulder", "عظام · الكتف"), sections: [{ key: "joint", name: B("Joint", "المفصل"), normal: B("Normal", "طبيعي") }] },
]
export const templateOf = (id: string) => REPORT_TEMPLATES.find((x) => x.id === id)
/** Template on a catalog exam's form (Add exam step 2). */
export const TEMPLATE_OPTIONS: { id: string; name: Bi }[] = [
  { id: "msk-shoulder", name: B("MSK · shoulder", "عظام · الكتف") },
  { id: "msk-knee", name: B("MSK · knee", "عظام · الركبة") },
  { id: "ct-chest-trauma", name: B("CT chest · trauma", "مقطعية صدر · إصابات") },
  { id: "free", name: B("Free text", "نص حر") },
]

/* ------------------------------------------------------------------ ICD-10 */

export const ICD10: { code: string; name: Bi }[] = [
  { code: "S06.9", name: B("Head injury", "إصابة بالراس") },
  { code: "R10.9", name: B("Abdominal pain", "ألم بالبطن") },
  { code: "M25.56", name: B("Knee pain", "ألم بالركبة") },
  { code: "M54.5", name: B("Low back pain", "ألم أسفل الظهر") },
  { code: "Z12.31", name: B("Breast screening", "فحص الثدي الدوري") },
  { code: "R05", name: B("Cough", "كحة") },
  { code: "J32.9", name: B("Chronic sinusitis", "التهاب الجيوب المزمن") },
  { code: "Q65.8", name: B("Hip dysplasia check", "فحص خلع الورك") },
  { code: "S62.1", name: B("Wrist injury", "إصابة بالرسغ") },
  { code: "N28.9", name: B("Kidney disorder", "مشكلة بالكلى") },
]

/* ------------------------------------------------------------------ helpers for the seed */

const P = (p: ImgPatient) => p
const pt = (initials: string, en: string, ar: string, mrn: string, sex: "male" | "female", ageMonths: number, extra: Partial<ImgPatient> = {}): ImgPatient => ({
  initials,
  name: B(en, ar),
  mrn,
  sex,
  ageMonths,
  ...extra,
})
const S = (en: string, ar: string, count: number, thumb: string): Series => ({ label: B(en, ar), count, thumb })
const row = (key: string, name: Bi, text: Bi, flag: FindingFlag, extra: Partial<ReportSection> = {}): ReportSection => ({ key, name, text, flag, abnormal: flag !== "normal", ...extra })
const N = B("Normal", "طبيعي")

/** A simple signed-off-able report for the sample exams that aren't the story patient. */
const quick = (template: string, rows: ReportSection[], impression: Bi, draftBy = "yasser"): StructuredReport => ({ templateId: template, sections: rows, impression, draftBy })

function exam(order: string, n: number, code: string, status: ExamStatus, scannerId: string, extra: Partial<ImagingExam> = {}): ImagingExam {
  const c = BASE_CATALOG.find((x) => x.code === code)!
  return {
    id: `${order}-${String(n).padStart(2, "0")}`,
    catalogId: code,
    modality: c.modality,
    bodyPart: c.bodyPart,
    contrast: c.contrast,
    scannerId,
    status,
    series: [],
    ...extra,
  }
}
const ev = (at: string, kind: ImgEvent["kind"], by?: string, note?: Bi, tone?: ImgEvent["tone"]): ImgEvent => ({ at: T(at), kind, by, note, tone })

/* ------------------------------------------------------------------ the story patient */

const ABDULLAH = P({
  initials: "AS",
  name: B("Abdullah Al-Shammari", "عبدالله الشمري"),
  mrn: "MRN-15530",
  sex: "male",
  ageMonths: 13 * 12,
  payer: B("Bupa", "بوبا"),
  medicines: B("Insulin glargine, aspart", "إنسولين جلارجين وأسبارت"),
  allergies: B("None known", "ما فيه"),
  conditions: B("type 1 diabetes", "سكري نوع 1"),
  contact: { phone: "+966 55 218 4410", relation: B("father", "الأب") },
  kidney: { at: "2026-10-02", egfr: 98 },
})

const IMG_0142: ImagingOrder = {
  id: "IMG-0142",
  patient: ABDULLAH,
  orderedBy: "zaki",
  clinicId: "peds",
  priority: "stat",
  createdAt: T("10:05"),
  diagnosisIcd10: "S06.9",
  diagnosis: B("Head injury after a fall", "إصابة بالراس بعد طيحة"),
  note: B(
    "Fell at school during a low sugar. Vomited twice and is drowsy. Please rule out a bleed.",
    "طاح في المدرسة وقت هبوط السكر. استفرغ مرتين ونعسان. نبي نستبعد النزيف."
  ),
  verifyCode: "7Q4-K2M",
  exams: [
    exam("IMG-0142", 1, "CT-201", "to_sign", "CT-1", {
      checkedInAt: T("10:14"),
      startedAt: T("10:21"),
      scannedAt: T("10:31"),
      reportedAt: T("10:52"),
      dueAt: T("11:21"),
      doseMSv: 1.8,
      technologist: "hanan",
      series: [S("Axial · brain", "محوري · الدماغ", 214, "brain"), S("Axial · bone", "محوري · العظم", 214, "bone"), S("Coronal", "تاجي", 78, "coronal"), S("Sagittal", "سهمي", 78, "sagittal")],
      report: {
        templateId: "ct-head",
        draftBy: "rana",
        sections: [
          row("fracture", B("Skull fracture", "كسر بالجمجمة"), B("Hairline", "شعري"), "abnormal", {
            group: B("CT brain · bone and bleed", "مقطعية الدماغ · العظم والنزيف"),
            where: B("Left parietal", "الجداري الأيسر"),
            normal: B("None", "ما فيه"),
            previous: B("First scan", "أول فحص"),
          }),
          row("shift", B("Midline shift", "انحراف الخط الأوسط"), B("3", "3"), "abnormal", {
            group: B("CT brain · bone and bleed", "مقطعية الدماغ · العظم والنزيف"),
            unit: "mm",
            normal: B("0", "0"),
          }),
          row("ventricles", B("Ventricles", "البطينات"), N, "normal", { group: B("CT brain · brain", "مقطعية الدماغ · الدماغ"), normal: N }),
          row("bleed", B("Bleed (extradural)", "نزيف (فوق الجافية)"), B("12", "12"), "critical", {
            group: B("CT brain · brain", "مقطعية الدماغ · الدماغ"),
            unit: "mm",
            normal: B("None", "ما فيه"),
            where: B("Left side", "الجهة اليسرى"),
          }),
          row("greywhite", B("Grey–white matter", "المادة الرمادية والبيضاء"), N, "normal", { group: B("CT brain · brain", "مقطعية الدماغ · الدماغ"), normal: N }),
          row("swelling", B("Brain swelling", "تورّم الدماغ"), B("Mild", "خفيف"), "mild", {
            group: B("CT brain · brain", "مقطعية الدماغ · الدماغ"),
            where: B("Left side", "الجهة اليسرى"),
            normal: B("None", "ما فيه"),
          }),
        ],
        impression: B(
          "12 mm extradural bleed with a hairline skull fracture and 3 mm midline shift. Neurosurgery to review now.",
          "نزيف فوق الجافية 12 مم مع كسر شعري بالجمجمة وانحراف بالخط الأوسط 3 مم. جراحة المخ والأعصاب تشوفه الحين."
        ),
      },
      critical: { text: B("12 mm extradural bleed · CT brain", "نزيف فوق الجافية 12 مم · مقطعية الدماغ"), foundAt: T("10:52") },
    }),
    exam("IMG-0142", 2, "CT-210", "to_sign", "CT-1", {
      checkedInAt: T("10:14"),
      startedAt: T("10:33"),
      scannedAt: T("10:36"),
      reportedAt: T("10:52"),
      dueAt: T("11:36"),
      doseMSv: 1.2,
      technologist: "hanan",
      series: [S("Axial · neck", "محوري · الرقبة", 104, "neck"), S("Sagittal · spine", "سهمي · الفقرات", 52, "spine")],
      report: {
        templateId: "ct-neck",
        draftBy: "rana",
        sections: [
          row("cspine", B("Cervical spine", "فقرات الرقبة"), B("No fracture", "ما فيه كسر"), "normal", { where: B("C1–C7", "C1–C7"), normal: B("No fracture", "ما فيه كسر") }),
          row("soft", B("Soft tissues", "الأنسجة الرخوة"), N, "normal", { normal: N }),
        ],
        impression: B("No neck fracture.", "ما فيه كسر بالرقبة."),
      },
    }),
    exam("IMG-0142", 3, "CT-220", "to_report", "CT-1", {
      checkedInAt: T("10:14"),
      startedAt: T("10:40"),
      scannedAt: T("10:48"),
      dueAt: T("12:30"),
      doseMSv: 2.4,
      technologist: "hanan",
      series: [S("Axial · lung", "محوري · الرئة", 156, "lung"), S("Axial · soft tissue", "محوري · الأنسجة", 156, "chest")],
      report: {
        templateId: "ct-chest-trauma",
        draftBy: "rana",
        sections: [
          row("lungs", B("Lungs", "الرئة"), B("Bruise 2 cm", "كدمة 2 سم"), "abnormal", { where: B("Right lower lobe", "الفص السفلي الأيمن"), normal: B("Clear", "صافية") }),
          row("pleura", B("Pleura", "غشاء الرئة"), B("Tiny fluid", "سوائل بسيطة"), "abnormal", { where: B("Right", "يمين"), normal: B("None", "ما فيه") }),
          row("heart", B("Heart and vessels", "القلب والأوعية"), N, "normal", { normal: N }),
          row("bones", B("Bones", "العظام"), B("", ""), "normal", { normal: B("No fracture", "ما فيه كسر") }),
        ],
        impression: B("Small right lung bruise and a tiny fluid layer. No collapsed lung. Bones still to add.", "كدمة صغيرة بالرئة اليمنى وطبقة سوائل بسيطة. ما فيه انكماش بالرئة. العظام باقي تنكتب."),
      },
    }),
    exam("IMG-0142", 4, "XR-131", "checked_in", "XR-1", { side: "left", checkedInAt: T("10:14"), dueAt: T("11:40") }),
  ],
  events: [
    ev("10:05", "ordered", "zaki"),
    ev("10:14", "checkedIn", "hanan", B("CT room · ID and wristband checked", "غرفة المقطعية · تأكدت من الهوية والسوار")),
    ev("10:21", "metal", "ali", B("None · checked by Ali Hassan", "ما فيه · تأكد علي حسن")),
    ev("10:24", "dose", "hanan", B("Child protocol · 4.2 mSv in total", "بروتوكول الأطفال · 4.2 mSv بالمجموع")),
    ev("10:52", "reported", "rana", B("Draft at 10:52 · Dr. Rana Al-Harbi", "مسودة 10:52 · د. رنا الحربي"), "info"),
  ],
}

/** Previous imaging on the side card (last 12 months). */
export const PREVIOUS_IMAGING: Record<string, { date: string; no: string; summary: Bi }[]> = {
  "MRN-15530": [
    { date: "2026-08-21", no: "IMG-0098", summary: B("X-ray left ankle · no fracture", "أشعة الكاحل الأيسر · ما فيه كسر") },
    { date: "2026-05-18", no: "IMG-0061", summary: B("Ultrasound abdomen · normal", "سونار بطن · طبيعي") },
    { date: "2026-02-12", no: "IMG-0017", summary: B("X-ray chest · normal", "أشعة صدر · طبيعية") },
  ],
}
/** "Compare" note on Write report: the last scan of the same area. */
export const COMPARE_NOTE: Record<string, Bi> = {
  "IMG-0142-03": B("Compare: no earlier CT chest. The last chest X-ray on {date} was normal.", "للمقارنة: ما فيه مقطعية صدر قبل. آخر أشعة صدر بتاريخ {date} كانت طبيعية."),
}
export const COMPARE_DATE: Record<string, string> = { "IMG-0142-03": "2026-02-12" }

/* ------------------------------------------------------------------ the rest of the sample day */

type Lite = {
  id: string
  patient: ImgPatient
  orderedBy: string
  clinicId?: string
  priority?: "stat" | "routine"
  exams: [code: string, status: ExamStatus, scanner: string, extra?: Partial<ImagingExam>][]
  createdAt: string
  ticket?: string
  queuedAt?: string
  prep?: Bi[]
  readFlag?: ImagingOrder["readFlag"]
  sentAt?: string
  diagnosisIcd10?: string
}
/** Each sample doctor's clinic (from the Doctors roster). */
const DOC_CLINIC: Record<string, string> = { zaki: "peds", saud: "peds", shehri: "internal", mansour: "cardio" }
function lite(o: Lite): ImagingOrder {
  return {
    id: o.id,
    patient: o.patient,
    patientId: o.patient.patientId,
    orderedBy: o.orderedBy,
    clinicId: o.clinicId ?? DOC_CLINIC[o.orderedBy] ?? "",
    priority: o.priority ?? "routine",
    createdAt: T(o.createdAt),
    diagnosisIcd10: o.diagnosisIcd10,
    diagnosis: o.diagnosisIcd10 ? ICD10.find((x) => x.code === o.diagnosisIcd10)?.name : undefined,
    ticket: o.ticket,
    queuedAt: o.queuedAt ? T(o.queuedAt) : undefined,
    prep: o.prep,
    readFlag: o.readFlag,
    sentAt: o.sentAt ? T(o.sentAt) : undefined,
    verifyCode: `${o.id.slice(-3)}-${o.id.slice(4, 6)}X`,
    exams: o.exams.map(([code, status, scanner, extra], i) => exam(o.id, i + 1, code, status, scanner, extra)),
    events: [ev(o.createdAt, "ordered", o.orderedBy)],
  }
}

const XS = (n: number) => [S("Frontal", "أمامي", 1, "xray"), S("Lateral", "جانبي", n - 1, "xray")]
const US = (n: number) => [S("Grey scale", "رمادي", n, "us")]
const MR = (n: number) => [S("T1 sagittal", "T1 سهمي", Math.round(n / 2), "mri"), S("T2 axial", "T2 محوري", n - Math.round(n / 2), "mri")]
const scanned = (checkedIn: string, started: string, done: string, extra: Partial<ImagingExam> = {}): Partial<ImagingExam> => ({
  checkedInAt: T(checkedIn),
  startedAt: T(started),
  scannedAt: T(done),
  ...extra,
})

export const ORDERS: ImagingOrder[] = [
  IMG_0142,
  lite({
    id: "IMG-0141",
    patient: pt("LH", "Lina Haddad", "لينا حداد", "MRN-19022", "female", 6 * 12, { patientId: "004857", contact: { phone: "+966 50 771 0034", relation: B("mother", "الأم") } }),
    orderedBy: "zaki",
    createdAt: "09:55",
    diagnosisIcd10: "R05",
    exams: [
      ["XR-101", "to_report", "XR-1", scanned("10:00", "10:02", "10:09", { dueAt: T("12:15"), series: XS(2), technologist: "ali" })],
      ["XR-110", "to_report", "XR-1", scanned("10:00", "10:05", "10:09", { dueAt: T("12:15"), series: XS(2), technologist: "ali" })],
    ],
  }),
  lite({
    id: "IMG-0140",
    patient: pt("OH", "Omar Al-Harbi", "عمر الحربي", "MRN-22310", "male", 3 * 12, { contact: { phone: "+966 54 300 1180", relation: B("father", "الأب") } }),
    orderedBy: "saud",
    priority: "stat",
    createdAt: "10:58",
    diagnosisIcd10: "R10.9",
    ticket: "C-07",
    queuedAt: "11:05",
    prep: [B("Fasted 6 h", "صايم 6 ساعات"), B("Full bladder", "المثانة مليانة")],
    exams: [["US-401", "checked_in", "US-1", { checkedInAt: T("11:05") }]],
  }),
  lite({
    id: "IMG-0139",
    patient: pt("SA", "Sara Ahmed", "سارة أحمد", "MRN-23118", "female", 34 * 12),
    orderedBy: "shehri",
    createdAt: "10:40",
    diagnosisIcd10: "M25.56",
    ticket: "C-08",
    queuedAt: "11:16",
    prep: [B("Safety form done", "نموذج السلامة جاهز")],
    exams: [
      ["MR-330", "checked_in", "MRI-1", { checkedInAt: T("11:16") }],
      ["MR-340", "checked_in", "MRI-1", { checkedInAt: T("11:16") }],
    ],
  }),
  lite({
    id: "IMG-0138",
    patient: pt("MQ", "Mona Al-Qahtani", "منى القحطاني", "MRN-14402", "female", 52 * 12, { payer: B("Tawuniya", "التعاونية") }),
    orderedBy: "mansour",
    createdAt: "09:40",
    diagnosisIcd10: "Z12.31",
    ticket: "C-09",
    queuedAt: "11:19",
    exams: [
      [
        "MG-501",
        "rescan",
        "MG-1",
        scanned("10:05", "10:10", "10:16", { series: [S("CC · both", "CC · الجهتين", 2, "mammo"), S("MLO · both", "MLO · الجهتين", 2, "mammo")], rescan: { reason: "moved", at: T("10:20"), by: "rana" } }),
      ],
    ],
  }),
  lite({
    id: "IMG-0137",
    patient: pt("RM", "Reem Al-Mutairi", "ريم المطيري", "MRN-23001", "female", 5, { contact: { phone: "+966 55 902 4471", relation: B("mother", "الأم") } }),
    orderedBy: "saud",
    priority: "stat",
    createdAt: "10:20",
    diagnosisIcd10: "Q65.8",
    exams: [["US-410", "to_report", "US-1", scanned("10:30", "10:35", "10:41", { dueAt: T("11:20"), series: US(24), technologist: "ali" })]],
  }),
  lite({
    id: "IMG-0136",
    patient: pt("FD", "Fahad Al-Dosari", "فهد الدوسري", "MRN-17654", "male", 11 * 12),
    orderedBy: "zaki",
    createdAt: "08:40",
    diagnosisIcd10: "S62.1",
    sentAt: "09:40",
    exams: [
      ["XR-101", "reported", "XR-1", scanned("08:50", "08:55", "08:58", { reportedAt: T("09:20"), signedAt: T("09:35"), series: XS(2), report: quick("xr-chest", [row("lungs", B("Lungs", "الرئة"), B("Clear", "صافية"), "normal")], B("Normal chest.", "صدر طبيعي."), "rana") })],
      ["XR-131", "reported", "XR-1", scanned("08:50", "08:59", "09:02", { side: "left", reportedAt: T("09:20"), signedAt: T("09:35"), series: XS(3), report: quick("xr-msk", [row("bones", B("Bones", "العظام"), B("No fracture", "ما فيه كسر"), "normal")], B("No wrist fracture.", "ما فيه كسر بالرسغ."), "rana") })],
    ],
  }),
  lite({
    id: "IMG-0135",
    patient: pt("YA", "Yousef Al-Amri", "يوسف العمري", "MRN-20418", "male", 8 * 12),
    orderedBy: "zaki",
    createdAt: "08:15",
    diagnosisIcd10: "J32.9",
    sentAt: "09:15",
    exams: [["CT-205", "reported", "CT-2", scanned("08:25", "08:30", "08:34", { reportedAt: T("08:58"), signedAt: T("09:10"), doseMSv: 0.6, series: [S("Coronal · bone", "تاجي · العظم", 96, "bone")], report: quick("ct-sinus", [row("sinus", B("Sinuses", "الجيوب"), B("Mild lining", "سماكة بسيطة"), "mild")], B("Mild sinus lining. No fluid.", "سماكة بسيطة بالجيوب. ما فيه سوائل."), "rana") })]],
  }),
  lite({
    id: "IMG-0134",
    patient: pt("KS", "Khalid Al-Subaie", "خالد السبيعي", "MRN-21877", "male", 9 * 12, { kidney: { at: "2026-10-20", egfr: 110 } }),
    orderedBy: "zaki",
    createdAt: "11:10",
    diagnosisIcd10: "R05",
    ticket: "C-10",
    queuedAt: "11:22",
    prep: [B("Kidney test OK", "تحليل الكلى سليم")],
    exams: [["CT-221", "checked_in", "CT-2", { checkedInAt: T("11:22") }]],
  }),
  lite({
    id: "IMG-0133",
    patient: pt("NB", "Nouf Al-Barrak", "نوف البراك", "MRN-18240", "female", 41 * 12),
    orderedBy: "mansour",
    createdAt: "10:10",
    diagnosisIcd10: "R05",
    readFlag: "compare",
    exams: [
      ["XR-101", "to_sign", "XR-1", scanned("10:30", "10:33", "10:36", { reportedAt: T("10:40"), series: XS(2), report: quick("xr-chest", [row("lungs", B("Lungs", "الرئة"), B("Small patch", "بقعة صغيرة"), "mild", { where: B("Left base", "القاعدة اليسرى") })], B("Small left basal patch. Compare with the last X-ray.", "بقعة صغيرة بقاعدة الرئة اليسرى. قارن بالأشعة السابقة.")) })],
      ["XR-110", "to_sign", "XR-1", scanned("10:30", "10:37", "10:39", { reportedAt: T("10:40"), series: XS(2), report: quick("xr-abdomen", [row("bowel", B("Bowel gas", "غازات الأمعاء"), N, "normal")], B("Normal abdomen.", "بطن طبيعي.")) })],
    ],
  }),
  lite({
    id: "IMG-0132",
    patient: pt("HD", "Hessa Al-Dossary", "حصة الدوسري", "MRN-13385", "female", 58 * 12, { kidney: { at: "2026-05-18", egfr: 52 }, payer: B("Bupa", "بوبا") }),
    orderedBy: "mansour",
    createdAt: "09:20",
    diagnosisIcd10: "R10.9",
    exams: [["CT-240", "ordered", "CT-2"]],
  }),
  lite({
    id: "IMG-0131",
    patient: pt("TS", "Turki Al-Saleh", "تركي الصالح", "MRN-16602", "male", 29 * 12),
    orderedBy: "shehri",
    createdAt: "09:30",
    diagnosisIcd10: "M54.5",
    readFlag: "normal",
    exams: [
      ["MR-330", "to_sign", "MRI-1", scanned("09:45", "09:50", "10:15", { reportedAt: T("10:31"), series: MR(180), report: quick("msk-knee", [row("menisci", B("Menisci", "الغضاريف الهلالية"), N, "normal")], B("Normal knee.", "ركبة طبيعية.")) })],
      ["MR-340", "to_sign", "MRI-1", scanned("09:45", "10:16", "10:28", { reportedAt: T("10:31"), series: MR(160), report: quick("mr-spine", [row("discs", B("Discs", "الديسك"), N, "normal")], B("Normal lumbar spine.", "فقرات قطنية طبيعية.")) })],
    ],
  }),
  lite({
    id: "IMG-0129",
    patient: pt("GM", "Ghada Al-Mansour", "غادة المنصور", "MRN-12907", "female", 47 * 12),
    orderedBy: "mansour",
    createdAt: "09:10",
    diagnosisIcd10: "Z12.31",
    readFlag: "suspicious",
    exams: [
      [
        "MG-501",
        "to_sign",
        "MG-1",
        scanned("09:30", "09:35", "09:44", {
          reportedAt: T("10:18"),
          series: [S("CC · both", "CC · الجهتين", 2, "mammo"), S("MLO · both", "MLO · الجهتين", 2, "mammo")],
          report: quick("mg-screen", [row("mass", B("Mass", "كتلة"), B("8 mm, irregular", "8 مم، غير منتظمة"), "abnormal", { where: B("Right upper outer", "الجهة اليمنى العلوية الخارجية") })], B("Suspicious 8 mm right breast mass. BI-RADS 4. Ultrasound and biopsy advised.", "كتلة مشتبه فيها 8 مم بالثدي الأيمن. BI-RADS 4. ننصح بسونار وخزعة.")),
        }),
      ],
    ],
  }),
  lite({
    id: "IMG-0127",
    patient: pt("AH", "Ali Hakami", "علي حكمي", "MRN-20977", "male", 61 * 12),
    orderedBy: "mansour",
    createdAt: "08:50",
    diagnosisIcd10: "N28.9",
    readFlag: "normal",
    exams: [["US-420", "to_sign", "US-1", scanned("09:20", "09:25", "09:40", { reportedAt: T("10:05"), series: US(18), report: quick("us-kidney", [row("kidneys", B("Kidneys", "الكلى"), N, "normal")], B("Normal kidneys.", "كلى طبيعية.")) })]],
  }),
]

/* ------------------------------------------------------------------ the rest of the day */

/**
 * Today's orders outside the sample list (the worklist shows the first page of 64). KPIs, filter and tab counts add
 * these to the live sample orders, so they match the design and still move when a sample order changes.
 */
export const OTHER_TODAY = { toScan: 7, toScanStat: 2, toReport: 16, toSign: 4, reported: 23 } as const
export const WORKLIST_TRENDS = { vsLastWeekPct: 8, avgReportMin: 46 } as const

/** Needs attention (Scanners tab): issues today outside the sample orders. */
export const ATTENTION: { name: Bi; what: Bi; outcome: Bi; tone: "success" | "info" }[] = [
  { name: B("Badr Al-Otaibi", "بدر العتيبي"), what: B("Contrast reaction · CT", "تحسس من الصبغة · مقطعية"), outcome: B("Handled 09:50", "انتعامل معه 09:50"), tone: "success" },
  { name: B("Hind Al-Zahrani", "هند الزهراني"), what: B("Not fasted · rebooked", "ما كانت صايمة · انحجز لها من جديد"), outcome: B("SMS sent", "انرسلت رسالة"), tone: "info" },
]

/** Prep guide (Scanners tab): what to tell patients before they come. */
export const PREP_GUIDE: { what: Bi; how: Bi }[] = [
  { what: B("CT with contrast", "مقطعية بالصبغة"), how: B("Fast 4 h · kidney test if over 60", "صيام 4 ساعات · تحليل كلى إذا فوق الستين") },
  { what: B("MRI", "رنين"), how: B("Remove all metal · safety form", "شيل كل المعادن · نموذج السلامة") },
  { what: B("Ultrasound abdomen", "سونار بطن"), how: B("Fast 6 h", "صيام 6 ساعات") },
  { what: B("Ultrasound pelvis", "سونار حوض"), how: B("Full bladder · 1 L water an hour before", "مثانة مليانة · لتر موية قبلها بساعة") },
  { what: B("Mammogram", "ماموجرام"), how: B("No deodorant or powder", "بدون مزيل عرق أو بودرة") },
  { what: B("X-ray", "أشعة عادية"), how: B("No prep · remove jewellery", "ما يحتاج تحضير · شيل الذهب والإكسسوارات") },
]

/* ------------------------------------------------------------------ reports */

export const MONTH = { from: "2026-11-01", to: IMG_TODAY, prevFrom: "2026-10-01" }
export const MONTH_KPIS = {
  exams: 4812,
  examsDeltaPct: 7,
  routineH: 2.4,
  routineTargetH: 4,
  statPct: 94,
  statTargetPct: 90,
  repeatPct: 1.8,
  repeatTargetPct: 2,
  callsOnTime: 41,
  callsTotal: 42,
  lateMin: 34,
}
/** Exams per day, last 2 weeks (Sun–Thu). */
export const PER_DAY: { date: string; n: number }[] = [
  { date: "2026-11-08", n: 286 },
  { date: "2026-11-09", n: 301 },
  { date: "2026-11-10", n: 294 },
  { date: "2026-11-11", n: 312 },
  { date: "2026-11-12", n: 279 },
  { date: "2026-11-15", n: 305 },
  { date: "2026-11-16", n: 318 },
  { date: "2026-11-17", n: 296 },
  { date: "2026-11-18", n: 309 },
  { date: "2026-11-19", n: 322 },
]
export const TOP_EXAMS: { code: string; n: number }[] = [
  { code: "XR-101", n: 1120 },
  { code: "CT-201", n: 640 },
  { code: "US-401", n: 512 },
  { code: "MR-330", n: 488 },
  { code: "MG-501", n: 401 },
]
export const REPEATS: { reason: "moved" | "position" | "prep" | "metal" | "side"; n: number }[] = [
  { reason: "moved", n: 38 },
  { reason: "position", n: 21 },
  { reason: "prep", n: 16 },
  { reason: "metal", n: 8 },
  { reason: "side", n: 4 },
]
/** Volume by type this month (Reports · "By type"). */
export const BY_TYPE: { m: Modality; n: number }[] = [
  { m: "xr", n: 1990 },
  { m: "ct", n: 1080 },
  { m: "us", n: 860 },
  { m: "mr", n: 520 },
  { m: "mg", n: 240 },
  { m: "dx", n: 70 },
  { m: "fl", n: 30 },
  { m: "nm", n: 22 },
]
