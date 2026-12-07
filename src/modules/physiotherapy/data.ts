import type { Bi } from "@/lib/mock/bi"
import { clinicName } from "@/modules/clinics/data"
import type {
  AidAdvice,
  CareType,
  Exercise,
  ExerciseArea,
  FoodPlan,
  FoodPlanTemplate,
  HomeProgram,
  Measure,
  PlanOfCare,
  ProgressReport,
  PtPatient,
  Session,
  SoapNote,
  Specialty,
  Therapist,
} from "./types"

/* Physiotherapy sample data (Figma file 3 · page "Physiotherapy"). The demo day is Thu 19 Nov 2026 (9 Jumada II 1448), 10:41. */

export const B = (en: string, ar: string): Bi => ({ en, ar })

export const PT_TODAY = "2026-11-19"
export const PT_NOW = `${PT_TODAY}T10:41`
const T = (hm: string, day = PT_TODAY) => `${day}T${hm}`

const minsOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16))
export const timeOf = (iso: string) => iso.slice(11, 16)
/** Whole minutes from a to b (b defaults to the demo clock). */
export const minsBetween = (a: string, b: string = PT_NOW) => minsOf(b) - minsOf(a) + (a.slice(0, 10) === b.slice(0, 10) ? 0 : 24 * 60)
export function addMins(iso: string, m: number) {
  const t = Math.max(0, Math.min(23 * 60 + 59, minsOf(iso) + m))
  return `${iso.slice(0, 11)}${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`
}
export function addDays(iso: string, n: number) {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return `${d.toISOString().slice(0, 10)}${iso.slice(10)}`
}
/** A session lasts 45 minutes. */
export const SESSION_MIN = 45
/** A progress report every 6 sessions (brief §2.9). */
export const REPORT_EVERY = 6

/** The physiotherapy letterhead on the printed progress report and home program. */
export const PT_FACILITY = {
  name: B("Al Noor Medical Center · Physiotherapy", "مركز النور الطبي · العلاج الطبيعي"),
  line: B("CBAHI accredited · Riyadh", "معتمد من سباهي · الرياض"),
  phone: "+966 11 400 2200",
  verifyUrl: "alnoor.sa/verify",
} as const

/* ------------------------------------------------------------------ staff */

/** The department's therapists (Physiotherapy › Therapists) and the dietitian who writes the food plans. */
export const THERAPISTS: Therapist[] = [
  { key: "nora", name: B("Nora Al-Qahtani", "نورة القحطاني"), initials: "NQ", specialty: "sports_ortho", female: true, senior: true },
  { key: "turki", name: B("Turki Al-Anazi", "تركي العنزي"), initials: "TA", specialty: "spine" },
  { key: "abeer", name: B("Abeer Al-Zahrani", "عبير الزهراني"), initials: "AZ", specialty: "pediatrics", female: true },
  { key: "ola", name: B("Ola Hamdan", "علا حمدان"), initials: "OH", specialty: "womens_health", female: true },
  { key: "majed", name: B("Majed Al-Dossary", "ماجد الدوسري"), initials: "MD", specialty: "neuro" },
  { key: "sami", name: B("Sami Al-Rashid", "سامي الراشد"), initials: "SR", specialty: "home_visits" },
]
export const DIETITIAN: Therapist = { key: "reem-s", name: B("Reem Al-Saleh", "ريم الصالح"), initials: "RS", specialty: "sports_ortho", female: true, dietitian: true }
export const therapistOf = (key: string) => THERAPISTS.find((x) => x.key === key) ?? (key === DIETITIAN.key ? DIETITIAN : undefined)
/** The signed-in senior therapist in the demo (signs notes and reports, logs red flags). */
export const SIGNER = "nora"
/** Physio reception (checks patients in). */
export const RECEPTION = "reception"

export const SPECIALTY_DOT: Record<Specialty, string> = {
  sports_ortho: "bg-amber-400",
  spine: "bg-violet-400",
  pediatrics: "bg-amber-200",
  womens_health: "bg-violet-400",
  neuro: "bg-amber-500",
  home_visits: "bg-amber-500",
}

/** "Therapists today" board as drawn (live sessions override it). */
export type BoardStatus = "in_session" | "free" | "break" | "leave"
export const BOARD: Record<string, { patient?: Bi; started?: string; ends?: string; status: BoardStatus; sessionId?: string }> = {
  nora: { patient: B("Fahad Al-Otaibi", "فهد العتيبي"), started: "09:05", ends: "09:50", status: "in_session", sessionId: "PT-0242-06" },
  turki: { status: "free" },
  abeer: { patient: B("Sara Ahmed", "سارة أحمد"), started: "10:00", ends: "10:45", status: "in_session" },
  ola: { patient: B("Huda Al-Ghamdi", "هدى الغامدي"), started: "09:00", ends: "09:40", status: "free" },
  majed: { patient: B("Khalid Al-Subaie", "خالد السبيعي"), started: "10:30", status: "break" },
  sami: { status: "leave" },
}

/* ------------------------------------------------------------------ patients */

const pt = (initials: string, en: string, ar: string, mrn: string, sex: "male" | "female", ageMonths: number, extra: Partial<PtPatient> = {}): PtPatient => ({
  initials,
  name: B(en, ar),
  mrn,
  sex,
  ageMonths,
  ...extra,
})
const BUPA = B("Bupa", "بوبا")
const TAWUNIYA = B("Tawuniya", "التعاونية")
const MEDGULF = B("MedGulf", "ميدغلف")

export const PT_PATIENTS = {
  fahad: pt("FO", "Fahad Al-Otaibi", "فهد العتيبي", "MRN-15530", "male", 42 * 12, { payer: BUPA }),
  huda: pt("HG", "Huda Al-Ghamdi", "هدى الغامدي", "MRN-19022", "female", 36 * 12, { payer: TAWUNIYA }),
  saad: pt("SH", "Saad Al-Harbi", "سعد الحربي", "MRN-22310", "male", 58 * 12, { payer: BUPA }),
  sara: pt("SA", "Sara Ahmed", "سارة أحمد", "MRN-23118", "female", 34 * 12, { patientId: "004812" }),
  mona: pt("MQ", "Mona Al-Qahtani", "منى القحطاني", "MRN-14402", "female", 52 * 12, { payer: TAWUNIYA }),
  reem: pt("RM", "Reem Al-Mutairi", "ريم المطيري", "MRN-23001", "female", 5, { payer: MEDGULF }),
  fahadD: pt("FD", "Fahad Al-Dosari", "فهد الدوسري", "MRN-17654", "male", 11 * 12),
  yousef: pt("YA", "Yousef Al-Amri", "يوسف العمري", "MRN-20418", "male", 8 * 12, { payer: BUPA }),
  nawal: pt("NS", "Nawal Al-Shehri", "نوال الشهري", "MRN-21877", "female", 66 * 12, { payer: BUPA }),
  khalid: pt("KS", "Khalid Al-Subaie", "خالد السبيعي", "MRN-24410", "male", 29 * 12, { payer: TAWUNIYA }),
  nouf: pt("NB", "Nouf Al-Barrak", "نوف البراك", "MRN-18240", "female", 49 * 12, { payer: BUPA }),
  turkiS: pt("TS", "Turki Al-Saleh", "تركي الصالح", "MRN-16102", "male", 38 * 12, { payer: TAWUNIYA }),
  ghada: pt("GM", "Ghada Al-Mansour", "غادة المنصور", "MRN-22905", "female", 31 * 12, { payer: BUPA }),
  ali: pt("AH", "Ali Hakami", "علي حكمي", "MRN-13377", "male", 63 * 12),
  badr: pt("BO", "Badr Al-Otaibi", "بدر العتيبي", "MRN-20991", "male", 71 * 12, { payer: BUPA }),
  hind: pt("HZ", "Hind Al-Zahrani", "هند الزهراني", "MRN-19560", "female", 45 * 12, { payer: TAWUNIYA }),
  maha: pt("MS", "Maha Al-Sudairi", "مها السديري", "MRN-21412", "female", 27 * 12),
  omar: pt("OD", "Omar Al-Dawsari", "عمر الدوسري", "MRN-18811", "male", 54 * 12, { payer: MEDGULF }),
  lama: pt("LJ", "Lama Al-Juhani", "لمى الجهني", "MRN-23340", "female", 22 * 12),
  ibrahim: pt("IQ", "Ibrahim Al-Qarni", "إبراهيم القرني", "MRN-15012", "male", 60 * 12, { payer: BUPA }),
}

/* ------------------------------------------------------------------ plans of care */

const ref = (doctorId: string, clinicEn: string, clinicAr: string, dxEn: string, dxAr: string, icd: string, extra: Partial<PlanOfCare["referral"]> = {}) => ({
  doctorId,
  clinic: B(clinicEn, clinicAr),
  diagnosis: B(dxEn, dxAr),
  icd,
  ...extra,
})
// v15.2: referring clinics read the Clinics seed's names.
const nameOf = (key: string): [string, string] => [clinicName(key).en, clinicName(key).ar]
const ORTHO = nameOf("ortho")
const plan = (p: Omit<PlanOfCare, "reportEvery" | "lastReportAt" | "status" | "goals"> & Partial<Pick<PlanOfCare, "lastReportAt" | "status" | "goals">>): PlanOfCare => ({
  reportEvery: REPORT_EVERY,
  lastReportAt: 0,
  status: "active",
  goals: [],
  ...p,
})

export const PLANS: PlanOfCare[] = [
  plan({
    id: "PT-0242",
    patient: PT_PATIENTS.fahad,
    detailed: true,
    referral: ref("shehri", ...ORTHO, "ACL reconstruction, left knee", "إعادة بناء الرباط الصليبي، الركبة اليسرى", "Z47.89", {
      surgery: B("6 weeks ago · hamstring graft", "قبل 6 أسابيع · طُعم من وتر الفخذ"),
      medicines: B("Paracetamol as needed", "باراسيتامول عند الحاجة"),
      allergies: B("None known", "ما فيه حساسية معروفة"),
      note: B(
        "Football injury. ACL rebuilt with a hamstring graft. Full weight-bearing allowed; no running before week 12.",
        "إصابة كورة. انبنى الرباط الصليبي بطُعم من وتر الفخذ. يقدر يحمّل وزنه كامل، وممنوع الجري قبل الأسبوع 12."
      ),
    }),
    therapistId: "nora",
    type: "post_op",
    program: [B("ACL rehab", "تأهيل الرباط الصليبي"), B("Left knee", "الركبة اليسرى")],
    goals: [B("Knee bend 135°", "ثني الركبة 135°"), B("Jogging test at week 12", "اختبار الجري بالأسبوع 12"), B("Back to football at week 16", "يرجع للكورة بالأسبوع 16")],
    sessionsPlanned: 12,
    sessionsUsed: 6,
    frequencyPerWeek: 2,
    startDate: "2026-10-08",
    endDate: "2026-12-24",
    insurer: BUPA,
    approvedSessions: 12,
    progress: "report_due",
    nextSession: T("10:00", "2026-11-22"),
    week: 6,
  }),
  plan({
    id: "PT-0241",
    patient: PT_PATIENTS.huda,
    referral: ref("shehri", ...ORTHO, "Low back pain", "ألم أسفل الظهر", "M54.5"),
    therapistId: "nora",
    type: "clinic",
    program: [B("Low back pain", "ألم أسفل الظهر"), B("Core program", "برنامج عضلات الجذع")],
    sessionsPlanned: 10,
    sessionsUsed: 4,
    frequencyPerWeek: 2,
    startDate: "2026-11-01",
    endDate: "2026-12-10",
    insurer: TAWUNIYA,
    approvedSessions: 10,
    progress: "on_track",
    nextSession: T("09:00", "2026-11-23"),
  }),
  plan({
    id: "PT-0240",
    patient: PT_PATIENTS.saad,
    referral: ref("shehri", ...ORTHO, "Rotator cuff repair, right shoulder", "إصلاح أوتار الكتف الأيمن", "Z47.89"),
    therapistId: "turki",
    type: "post_op",
    program: [B("Shoulder repair", "إصلاح الكتف")],
    sessionsPlanned: 12,
    sessionsUsed: 5,
    frequencyPerWeek: 2,
    startDate: "2026-10-29",
    endDate: "2026-12-31",
    insurer: BUPA,
    approvedSessions: 12,
    progress: "on_track",
    nextSession: T("10:30", "2026-11-23"),
    week: 3,
  }),
  plan({
    id: "PT-0239",
    patient: PT_PATIENTS.sara,
    referral: ref("shehri", ...ORTHO, "Neck pain", "ألم الرقبة", "M54.2"),
    therapistId: "turki",
    type: "clinic",
    program: [B("Neck pain", "ألم الرقبة"), B("Posture", "القوام")],
    sessionsPlanned: 6,
    sessionsUsed: 2,
    frequencyPerWeek: 2,
    startDate: "2026-11-12",
    endDate: "2026-12-03",
    progress: "on_track",
    nextSession: T("10:30", "2026-11-24"),
  }),
  plan({
    id: "PT-0238",
    patient: PT_PATIENTS.mona,
    referral: ref("shehri", ...ORTHO, "Knee osteoarthritis", "خشونة الركبة", "M17.1"),
    therapistId: "abeer",
    type: "clinic",
    program: [B("Knee arthritis", "خشونة الركبة")],
    sessionsPlanned: 8,
    sessionsUsed: 3,
    frequencyPerWeek: 2,
    startDate: "2026-11-05",
    endDate: "2026-12-10",
    insurer: TAWUNIYA,
    approvedSessions: 8,
    progress: "slow",
    nextSession: T("10:00", "2026-11-22"),
  }),
  plan({
    id: "PT-0237",
    patient: PT_PATIENTS.reem,
    referral: ref("saud", ...nameOf("peds"), "Congenital torticollis", "صعر الرقبة الخلقي", "Q68.0"),
    therapistId: "abeer",
    type: "pediatric",
    program: [B("Torticollis", "ميلان الرقبة")],
    sessionsPlanned: 10,
    sessionsUsed: 3,
    frequencyPerWeek: 1,
    startDate: "2026-10-29",
    endDate: "2027-01-07",
    insurer: MEDGULF,
    approvedSessions: 10,
    progress: "on_track",
    nextSession: T("11:20", "2026-11-26"),
  }),
  plan({
    id: "PT-0236",
    patient: PT_PATIENTS.fahadD,
    referral: ref("shehri", ...ORTHO, "Ankle sprain", "التواء الكاحل", "S93.4"),
    therapistId: "turki",
    type: "clinic",
    program: [B("Ankle sprain", "التواء الكاحل"), B("Balance", "التوازن")],
    sessionsPlanned: 6,
    sessionsUsed: 4,
    frequencyPerWeek: 2,
    startDate: "2026-11-05",
    endDate: "2026-11-26",
    progress: "on_track",
    nextSession: T("09:00", "2026-11-23"),
  }),
  plan({
    id: "PT-0235",
    patient: PT_PATIENTS.yousef,
    referral: ref("shehri", ...ORTHO, "Idiopathic scoliosis", "انحناء العمود الفقري", "M41.1"),
    therapistId: "nora",
    type: "clinic",
    program: [B("Scoliosis", "انحناء العمود الفقري")],
    sessionsPlanned: 12,
    sessionsUsed: 7,
    frequencyPerWeek: 1,
    startDate: "2026-10-01",
    endDate: "2026-12-24",
    insurer: BUPA,
    approvedSessions: 12,
    lastReportAt: 6,
    progress: "on_track",
    nextSession: T("08:30", "2026-11-26"),
  }),
  plan({
    id: "PT-0244",
    patient: PT_PATIENTS.nawal,
    referral: ref("shehri", ...ORTHO, "Total hip replacement, left", "تبديل مفصل الورك الأيسر", "Z96.642"),
    therapistId: "turki",
    type: "post_op",
    program: [B("Hip replacement", "تبديل مفصل الورك")],
    sessionsPlanned: 12,
    sessionsUsed: 6,
    frequencyPerWeek: 2,
    startDate: "2026-10-15",
    endDate: "2026-12-17",
    insurer: BUPA,
    // Bupa approved 6 sessions; today is session 7 (the check-in warning).
    approvedSessions: 6,
    lastReportAt: 6,
    progress: "normal",
    nextSession: T("11:00", "2026-11-23"),
    week: 6,
  }),
  plan({
    id: "PT-0243",
    patient: PT_PATIENTS.khalid,
    referral: ref("shehri", ...ORTHO, "Ankle sprain", "التواء الكاحل", "S93.4"),
    therapistId: "majed",
    type: "clinic",
    program: [B("Ankle sprain", "التواء الكاحل"), B("Balance", "التوازن")],
    sessionsPlanned: 8,
    sessionsUsed: 0,
    frequencyPerWeek: 2,
    startDate: PT_TODAY,
    endDate: "2026-12-17",
    insurer: TAWUNIYA,
    approvedSessions: 8,
    status: "assessment",
    progress: "normal",
    nextSession: T("10:00", "2026-11-22"),
  }),
  plan({
    id: "PT-0233",
    patient: PT_PATIENTS.nouf,
    referral: ref("shehri", ...ORTHO, "Frozen shoulder", "تيبّس الكتف", "M75.0"),
    therapistId: "ola",
    type: "clinic",
    program: [B("Frozen shoulder", "تيبّس الكتف"), B("Home program", "برنامج منزلي")],
    sessionsPlanned: 10,
    sessionsUsed: 9,
    frequencyPerWeek: 2,
    startDate: "2026-10-12",
    endDate: "2026-11-23",
    insurer: BUPA,
    approvedSessions: 10,
    lastReportAt: 6,
    progress: "on_track",
    nextSession: T("13:30"),
  }),
  plan({
    id: "PT-0231",
    patient: PT_PATIENTS.turkiS,
    referral: ref("shehri", ...ORTHO, "Lumbar disc herniation", "انزلاق غضروفي قطني", "M51.2"),
    therapistId: "turki",
    type: "clinic",
    program: [B("Disc herniation", "انزلاق غضروفي"), B("Lower back", "أسفل الظهر")],
    sessionsPlanned: 8,
    sessionsUsed: 3,
    frequencyPerWeek: 2,
    startDate: "2026-11-08",
    endDate: "2026-12-06",
    insurer: TAWUNIYA,
    approvedSessions: 8,
    progress: "on_track",
    nextSession: T("09:30", "2026-11-23"),
  }),
  plan({
    id: "PT-0229",
    patient: PT_PATIENTS.ghada,
    referral: ref("shehri", ...nameOf("obgyn"), "Postnatal pelvic floor weakness", "ضعف عضلات الحوض بعد الولادة", "O90.89"),
    therapistId: "ola",
    type: "clinic",
    program: [B("Post-natal", "بعد الولادة")],
    sessionsPlanned: 6,
    sessionsUsed: 4,
    frequencyPerWeek: 1,
    startDate: "2026-10-20",
    endDate: "2026-12-01",
    insurer: BUPA,
    approvedSessions: 6,
    progress: "slow",
    nextSession: T("11:00", "2026-11-24"),
    nextLate: true,
  }),
  plan({
    id: "PT-0227",
    patient: PT_PATIENTS.ali,
    referral: ref("shehri", "Neurology", "الأعصاب", "Stroke, right-side weakness", "جلطة دماغية مع ضعف الجهة اليمنى", "I69.351"),
    therapistId: "majed",
    type: "clinic",
    program: [B("Stroke rehab", "تأهيل بعد الجلطة")],
    sessionsPlanned: 24,
    sessionsUsed: 14,
    frequencyPerWeek: 3,
    startDate: "2026-09-20",
    endDate: "2026-12-20",
    lastReportAt: 12,
    progress: "normal",
    nextSession: T("08:30", "2026-11-25"),
    nextLate: true,
  }),
  // Plans behind the other sessions today (Show more).
  ...(
    [
      ["PT-0234", PT_PATIENTS.badr, "majed", "Balance after a fall", "التوازن بعد طيحة", "R26.81", "Balance", "التوازن", 10, 5],
      ["PT-0232", PT_PATIENTS.hind, "ola", "Plantar fasciitis", "التهاب اللفافة الأخمصية", "M72.2", "Heel pain", "ألم الكعب", 6, 5],
      ["PT-0230", PT_PATIENTS.maha, "abeer", "Tennis elbow", "التهاب وتر الكوع", "M77.1", "Tennis elbow", "التهاب الكوع", 6, 3],
      ["PT-0228", PT_PATIENTS.omar, "turki", "Total knee replacement, right", "تبديل مفصل الركبة اليمنى", "Z96.651", "Knee replacement", "تبديل الركبة", 12, 8],
      ["PT-0226", PT_PATIENTS.lama, "nora", "Patellofemoral pain", "ألم مفصل الرضفة", "M22.2", "Knee pain", "ألم الركبة", 8, 2],
      ["PT-0225", PT_PATIENTS.ibrahim, "majed", "Parkinson's disease", "مرض باركنسون", "G20", "Gait training", "تدريب المشي", 12, 9],
    ] as const
  ).map(([id, patient, therapistId, dxEn, dxAr, icd, chipEn, chipAr, planned, used]) =>
    plan({
      id,
      patient,
      referral: ref("shehri", ...ORTHO, dxEn, dxAr, icd),
      therapistId,
      type: "clinic" as CareType,
      program: [B(chipEn, chipAr)],
      sessionsPlanned: planned,
      sessionsUsed: used,
      lastReportAt: used >= REPORT_EVERY ? REPORT_EVERY : 0,
      frequencyPerWeek: 2,
      startDate: "2026-10-20",
      endDate: id === "PT-0232" ? "2026-11-22" : "2026-12-20",
      progress: "on_track",
      nextSession: T("09:00", "2026-11-23"),
    })
  ),
]

/** Active plans that aren't seeded one by one (Plans of care · 46 active, 5 end this week, 3 need a report). */
export const OTHER_PLANS = { active: 46 - 20, endingThisWeek: 2, needReport: 2 }

/** Previous plans of the same patient (side card, last 2 years). */
export const PREVIOUS_PLANS: Record<string, { at: string; no: string; text: Bi }[]> = {
  "MRN-15530": [
    { at: "2026-01-20", no: "PT-0098", text: B("Lower back pain · 6 sessions · discharged", "ألم أسفل الظهر · 6 جلسات · طلع") },
    { at: "2025-07-01", no: "PT-0061", text: B("Ankle sprain · 4 sessions · discharged", "التواء الكاحل · 4 جلسات · طلع") },
    { at: "2025-04-10", no: "PT-0017", text: B("Neck pain · 5 sessions · discharged", "ألم الرقبة · 5 جلسات · طلع") },
  ],
}

/* ------------------------------------------------------------------ sessions today */

const S = (s: Omit<Session, "exercisesDone" | "exercisesTodo"> & Partial<Pick<Session, "exercisesDone" | "exercisesTodo">>): Session => ({ exercisesDone: [], exercisesTodo: [], ...s })
const ROOM2 = B("Room 2", "غرفة 2")

/** The session note template filled for PT-0242 (3 of 4 parts). */
export const NOTE_0242: SoapNote = {
  template: "knee-acl",
  subjective: "Pain 2/10 on stairs",
  subjectiveDetail: "Sleeps well, no night pain",
  objective: "Bend 115°, swelling 1.5 cm",
  objectiveDetail: "Left knee",
  treatment: "Bike 10 min, squats, step-ups, ice",
  treatmentDetail: "25 min in the gym",
  assessment: "Good progress. Still below goal for bend and balance. On track to start jogging at week 12.",
  plan: "",
}
export const NOTE_0242_AR: Partial<SoapNote> = {
  subjective: "الألم 2/10 على الدرج",
  subjectiveDetail: "ينام زين، وما فيه ألم بالليل",
  objective: "الثني 115°، التورّم 1.5 سم",
  objectiveDetail: "الركبة اليسرى",
  treatment: "سيكل 10 د، قرفصاء، طلوع درجة، ثلج",
  treatmentDetail: "25 د في الصالة",
  assessment: "تقدّم زين. باقي تحت الهدف في الثني والتوازن. ماشي صح عشان يبدأ الجري الخفيف بالأسبوع 12.",
}
/** The last session's note, for the Last session / Change columns. */
export const LAST_NOTE_0242 = {
  subjective: B("Pain 4/10", "الألم 4/10"),
  objective: B("Bend 105°", "الثني 105°"),
  treatment: B("Same program", "نفس البرنامج"),
  plan: B("Add one-leg work", "أضف تمارين على رجل وحدة"),
  change: { subjective: "better", objective: "better", treatment: "same", plan: "same" } as Record<string, "better" | "worse" | "same">,
}

export const SESSIONS: Session[] = [
  S({
    id: "PT-0242-06",
    planId: "PT-0242",
    n: 6,
    therapistId: "nora",
    room: ROOM2,
    start: T("09:00"),
    status: "in_session",
    checkedInAt: T("08:52"),
    startedAt: T("09:05"),
    painBefore: 2,
    exercisesDone: ["EX-001", "EX-104"],
    exercisesTodo: ["EX-211"],
    note: NOTE_0242,
  }),
  S({ id: "PT-0241-05", planId: "PT-0241", n: 5, therapistId: "nora", room: B("Gym", "الصالة"), start: T("09:00"), status: "note_to_write", checkedInAt: T("08:55"), startedAt: T("09:00"), endedAt: T("09:40"), painBefore: 4 }),
  S({
    id: "PT-0240-06",
    planId: "PT-0240",
    n: 6,
    therapistId: "turki",
    start: T("10:30"),
    status: "checked_in",
    ticket: "C-07",
    checkedInAt: T("10:32"),
    chips: [
      { text: B("Shoulder", "الكتف"), tone: "amber" },
      { text: B("Sling on", "معلّق الكتف"), tone: "gray" },
      { text: B("Pain 4/10", "الألم 4/10"), tone: "gray" },
    ],
  }),
  S({
    id: "PT-0239-03",
    planId: "PT-0239",
    n: 3,
    therapistId: "turki",
    start: T("10:30"),
    status: "checked_in",
    ticket: "C-08",
    checkedInAt: T("10:33"),
    chips: [
      { text: B("Neck", "الرقبة"), tone: "red" },
      { text: B("Pain 5/10", "الألم 5/10"), tone: "gray" },
    ],
  }),
  S({ id: "PT-0238-04", planId: "PT-0238", n: 4, therapistId: "abeer", start: T("10:20"), status: "missed", missed: { reason: "forgot", at: T("10:35") } }),
  S({ id: "PT-0237-04", planId: "PT-0237", n: 4, therapistId: "abeer", start: T("11:20"), status: "upcoming" }),
  S({
    id: "PT-0236-04",
    planId: "PT-0236",
    n: 4,
    therapistId: "turki",
    start: T("08:45"),
    status: "done",
    startedAt: T("08:50"),
    endedAt: T("09:35"),
    note: { subjective: "", objective: "", treatment: "", assessment: "", plan: "", signedBy: "turki", signedAt: T("09:40") },
  }),
  S({
    id: "PT-0235-07",
    planId: "PT-0235",
    n: 7,
    therapistId: "nora",
    start: T("08:00"),
    status: "done",
    startedAt: T("08:05"),
    endedAt: T("08:50"),
    note: { subjective: "", objective: "", treatment: "", assessment: "", plan: "", signedBy: "nora", signedAt: T("09:15") },
  }),
  // The rest of today (Show more): two more waiting, two notes to write (one from yesterday), five done, one more later.
  S({
    id: "PT-0244-07",
    planId: "PT-0244",
    n: 7,
    therapistId: "turki",
    start: T("11:00"),
    status: "checked_in",
    ticket: "C-09",
    checkedInAt: T("10:36"),
    chips: [{ text: B("Hip", "الورك"), tone: "violet" }],
  }),
  S({
    id: "PT-0243-01",
    planId: "PT-0243",
    n: 1,
    therapistId: "majed",
    start: T("11:00"),
    status: "checked_in",
    ticket: "C-10",
    checkedInAt: T("10:39"),
    chips: [
      { text: B("Ankle", "الكاحل"), tone: "sky" },
      { text: B("First session", "أول جلسة"), tone: "gray" },
    ],
  }),
  S({ id: "PT-0234-05", planId: "PT-0234", n: 5, therapistId: "majed", start: T("09:00"), status: "note_to_write", startedAt: T("09:05"), endedAt: T("09:50") }),
  S({ id: "PT-0232-05", planId: "PT-0232", n: 5, therapistId: "ola", start: T("15:00", "2026-11-18"), status: "note_to_write", startedAt: T("15:00", "2026-11-18"), endedAt: T("15:45", "2026-11-18") }),
  ...(
    [
      ["PT-0230-03", "PT-0230", 3, "abeer", "08:00"],
      ["PT-0228-08", "PT-0228", 8, "turki", "08:00"],
      ["PT-0226-02", "PT-0226", 2, "nora", "09:50"],
      ["PT-0225-09", "PT-0225", 9, "majed", "08:15"],
      ["PT-0231-03", "PT-0231", 3, "turki", "09:30"],
    ] as const
  ).map(([id, planId, n, therapistId, at]) =>
    S({ id, planId, n, therapistId, start: T(at), status: "done", startedAt: T(at), endedAt: addMins(T(at), SESSION_MIN), note: { subjective: "", objective: "", treatment: "", assessment: "", plan: "", signedBy: therapistId, signedAt: addMins(T(at), 50) } })
  ),
  S({ id: "PT-0233-10", planId: "PT-0233", n: 10, therapistId: "ola", start: T("13:30"), status: "upcoming" }),
]

/** Today's KPI trends as drawn. */
export const TODAY_TRENDS = { vsLastWeekPct: 8 }

/* ------------------------------------------------------------------ measures (PT-0242) */

const M = (key: string, group: Measure["group"], en: string, ar: string, unit: Measure["unit"], start: Measure["start"], current: Measure["current"], goal: Measure["goal"], trend: Measure["trend"]): Measure => ({
  key,
  group,
  label: B(en, ar),
  unit,
  start,
  current,
  goal,
  trend,
})
const NONE = B("None", "ما فيه")
export const MEASURES: Record<string, Measure[]> = {
  "PT-0242": [
    M("bend", "rom", "Knee bend", "ثني الركبة", "°", 70, 115, 135, "below"),
    M("lag", "rom", "Extension lag", "نقص فرد الركبة", "°", 12, 3, 0, "below"),
    M("pain_rest", "strength", "Pain at rest", "الألم وهو مرتاح", "0–10", B("3/10", "3/10"), NONE, NONE, "on"),
    M("swelling", "strength", "Thigh swelling", "تورّم الفخذ", B("cm", "سم"), 4.0, 1.5, 0, "above"),
    M("unaided", "strength", "Walks unaided", "يمشي بدون عكاز", "—", B("No", "لا"), B("Yes", "إيه"), B("Yes", "إيه"), "on"),
    M("balance", "strength", "One-leg balance", "التوازن على رجل", B("s", "ث"), 5, 18, 30, "improving"),
    M("koos", "function", "KOOS score", "مقياس KOOS", "/100", 41, 68, 90, "improving"),
    M("pain_now", "function", "Pain now", "الألم الحين", "0–10", 6, 2, 0, "improving"),
  ],
}
export const MEASURED = { at: T("09:20"), by: "nora", tool: B("goniometer", "مقياس الزوايا") }
/** Planned measures (Assessment & progress, last card). */
export const PLANNED_MEASURES: Record<string, { name: Bi; when: Bi }[]> = {
  "PT-0242": [
    { name: B("Gait analysis", "تحليل المشي"), when: B("Re-test at session 8", "إعادة القياس بالجلسة 8") },
    { name: B("Return-to-running test", "اختبار الرجوع للجري"), when: B("Planned · week 12", "مخطط · الأسبوع 12") },
  ],
}
export const CLIPS: Record<string, { name: Bi; kind: "squat" | "gait" }[]> = {
  "PT-0242": [
    { name: B("Squat · week 1", "القرفصاء · الأسبوع 1"), kind: "squat" },
    { name: B("Squat · week 6", "القرفصاء · الأسبوع 6"), kind: "squat" },
    { name: B("Gait · week 1", "المشي · الأسبوع 1"), kind: "gait" },
    { name: B("Gait · week 6", "المشي · الأسبوع 6"), kind: "gait" },
  ],
}

/* ------------------------------------------------------------------ exercises */

const EX = (
  code: string,
  nameEn: string,
  nameAr: string,
  area: ExerciseArea,
  equipment: Bi[],
  dose: [string, string],
  level: Exercise["level"],
  active = true,
  extra: Partial<Exercise> = {}
): Exercise => ({
  code,
  nameEn,
  nameAr,
  area,
  equipment,
  shownAs: "video",
  video: `library/${code.toLowerCase()}.mp4`,
  defaultDose: { sets: 3, text: B(...dose) },
  level,
  stages: [],
  painWarning: true,
  active,
  ...extra,
})
const NOEQ: Bi[] = []
export const BASE_EXERCISES: Exercise[] = [
  EX("EX-104", "Wall squat", "القرفصاء على الجدار", "knee", [B("Wall", "جدار")], ["3 × 12", "3 × 12"], "easy"),
  EX("EX-118", "Step-ups", "طلوع الدرجة", "knee", [B("Step 15 cm", "درجة 15 سم")], ["3 × 10", "3 × 10"], "medium"),
  EX("EX-131", "One-leg deadlift", "الرفعة على رجل وحدة", "knee", [B("Dumbbell 4 kg", "دمبل 4 كيلو")], ["3 × 8 each side", "3 × 8 كل جهة"], "hard"),
  EX("EX-205", "Chin tucks", "سحب الذقن", "back_neck", NOEQ, ["2 × 10 · hold 5 s", "2 × 10 · ثبّت 5 ث"], "easy"),
  EX("EX-220", "Bird dog", "تمرين الطير والكلب", "back_neck", [B("Mat", "مفرش")], ["3 × 10 each side", "3 × 10 كل جهة"], "medium"),
  EX("EX-211", "One-leg balance", "التوازن على رجل", "balance", NOEQ, ["3 × 30 s", "3 × 30 ث"], "easy"),
  EX("EX-302", "Pendulum swing", "مرجحة الكتف", "shoulder", [B("Table", "طاولة")], ["2 × 1 min", "2 × 1 د"], "easy"),
  EX("EX-315", "Band external rotation", "تدوير الكتف للخارج بالحبل", "shoulder", [B("Resistance band", "حبل مطاطي")], ["3 × 15", "3 × 15"], "medium"),
  EX("EX-410", "Pelvic floor squeeze", "شد عضلات الحوض", "womens_health", [B("Fast 6 h", "صيام 6 س")], ["10 × 5 s, 3 a day", "10 × 5 ث، 3 مرات باليوم"], "easy"),
  EX("EX-505", "Sit to stand", "القيام من الكرسي", "neuro", [B("Chair", "كرسي")], ["5 × 5", "5 × 5"], "medium", false),
  // Not in the first page of the library table (search finds them).
  EX("EX-001", "Bike warm-up", "تحمية على السيكل", "knee", [B("Exercise bike", "سيكل ثابت")], ["10 min", "10 د"], "easy"),
  EX("EX-107", "Straight-leg raise", "رفع الرجل مفرودة", "knee", [B("Mat", "مفرش")], ["3 × 12", "3 × 12"], "easy"),
  EX("EX-110", "Terminal knee extension", "فرد الركبة بالحبل", "knee", [B("Resistance band", "حبل مطاطي")], ["3 × 15", "3 × 15"], "easy"),
  EX("EX-125", "Hamstring curl", "ثني الركبة على البطن", "knee", [B("Ankle weight", "وزن للكاحل")], ["3 × 12", "3 × 12"], "medium"),
  EX("EX-208", "Cat–camel", "تمرين القطة والجمل", "back_neck", [B("Mat", "مفرش")], ["2 × 10", "2 × 10"], "easy"),
  EX("EX-214", "Tandem walk", "المشي على خط", "balance", NOEQ, ["3 × 10 m", "3 × 10 م"], "medium"),
  EX("EX-230", "Dead bug", "تمرين الحشرة", "back_neck", [B("Mat", "مفرش")], ["3 × 10", "3 × 10"], "medium"),
  EX("EX-321", "Wall slides", "زحلقة الذراع على الجدار", "shoulder", [B("Wall", "جدار")], ["3 × 10", "3 × 10"], "easy"),
  EX("EX-601", "Clamshell", "تمرين المحارة", "hip", [B("Mat", "مفرش")], ["3 × 15 each side", "3 × 15 كل جهة"], "easy"),
  EX("EX-702", "Tummy time reach", "مدّ اليد على البطن", "pediatric", [B("Mat", "مفرش")], ["3 × 2 min", "3 × 2 د"], "easy"),
]
/** The library holds 186 exercises in 8 areas; the rest aren't seeded one by one. */
export const LIBRARY_TOTAL = 186
export const AREA_COUNT = 8

/* ------------------------------------------------------------------ prescriptions (PT-0242) */

export const HOME_PROGRAMS: Record<string, HomeProgram> = {
  "PT-0242": {
    planId: "PT-0242",
    perDay: 2,
    sentToApp: true,
    items: [
      { exerciseCode: "EX-104", dose: B("3 sets × 12 · hold 5 s · bend to 90° only", "3 مجموعات × 12 · ثبّت 5 ث · اثنِ لين 90° بس"), done: 5 },
      { exerciseCode: "EX-211", dose: B("3 × 30 s · near a wall · eyes open", "3 × 30 ث · قريب من جدار · عيونك مفتوحة"), done: 4 },
      { exerciseCode: "EX-118", dose: B("3 sets × 10 · 15 cm step · slow on the way down", "3 مجموعات × 10 · درجة 15 سم · انزل على مهلك"), isNew: true },
    ],
  },
}
export const AIDS: Record<string, AidAdvice> = {
  "PT-0242": {
    planId: "PT-0242",
    items: [
      { kind: "aid", tag: B("8 wk", "8 أسابيع"), tone: "info", title: B("Knee brace", "دعامة الركبة"), text: B("Hinged brace · wear it walking outside · until week 8", "دعامة بمفصل · البسها وانت تمشي برا · لين الأسبوع 8"), until: "2026-12-03" },
      { kind: "aid", tag: B("Done", "خلصت"), tone: "success", title: B("Crutches", "العكاكيز"), text: B("Stopped at week 4 · walks unaided", "وقفها بالأسبوع 4 · يمشي بدونها") },
      { kind: "advice", tag: B("Daily", "يومي"), tone: "neutral", title: B("Ice pack", "كمادة ثلج"), text: B("15 min after exercises, 2 times a day", "15 د بعد التمارين، مرتين باليوم") },
      { kind: "medicine", tag: B("If pain", "عند الألم"), tone: "warning", title: B("Medicines (from Dr. Majed)", "الأدوية (من د. ماجد)"), text: B("Paracetamol 1 g as needed, up to 3 times a day", "باراسيتامول 1 جم عند الحاجة، لين 3 مرات باليوم") },
      { kind: "advice", tag: B("Wk 16", "أسبوع 16"), tone: "neutral", title: B("Return to sport", "الرجوع للرياضة"), text: B("Football training only after the running test · Dr. Majed Al-Shehri", "تمارين الكورة بس بعد اختبار الجري · د. ماجد الشهري") },
    ],
  },
}

/* ------------------------------------------------------------------ food */

export const FOOD_TEMPLATES: FoodPlanTemplate[] = [
  { code: "FP-01", nameEn: "Lose weight, protect the knee", nameAr: "نزّل وزنك وريّح ركبتك", goal: "weight", kcal: 1800, proteinG: 110, patients: 14, tags: ["knee", "weight"], active: true },
  { code: "FP-02", nameEn: "Rebuild muscle after surgery", nameAr: "ابنِ عضلك بعد العملية", goal: "muscle", kcal: 2200, proteinG: 140, patients: 9, tags: ["post-op"], active: true },
  { code: "FP-03", nameEn: "Anti-inflammatory", nameAr: "مضاد للالتهاب", goal: "bone", kcal: 2000, proteinG: 100, patients: 11, tags: ["joint"], active: true },
  { code: "FP-04", nameEn: "Bone health (osteoporosis)", nameAr: "صحة العظام (هشاشة العظام)", goal: "bone", kcal: 1900, proteinG: 90, patients: 7, tags: ["bone"], active: true },
  { code: "FP-05", nameEn: "Diabetes-friendly rehab", nameAr: "تأهيل يناسب السكري", goal: "diabetes", kcal: 1700, proteinG: 95, patients: 8, tags: ["diabetes"], active: true },
  { code: "FP-06", nameEn: "Pregnancy and after birth", nameAr: "الحمل وبعد الولادة", goal: "other", kcal: 2300, proteinG: 100, patients: 4, tags: ["women"], active: true },
  { code: "FP-07", nameEn: "Active kids", nameAr: "أطفال نشيطين", goal: "other", kcal: 1600, proteinG: 60, patients: 3, tags: ["kids"], active: true },
  { code: "FP-08", nameEn: "Soft diet after stroke", nameAr: "أكل لين بعد الجلطة", goal: "other", kcal: 1800, proteinG: 85, patients: 5, tags: ["neuro"], active: true },
  { code: "FP-09", nameEn: "Healthy heart", nameAr: "قلب سليم", goal: "other", kcal: 1900, proteinG: 90, patients: 2, tags: ["heart"], active: true },
  { code: "FP-10", nameEn: "Light meals for older adults", nameAr: "وجبات خفيفة لكبار السن", goal: "muscle", kcal: 1600, proteinG: 80, patients: 1, tags: ["older"], active: false },
]

export const FOOD_PLANS: Record<string, FoodPlan> = {
  "PT-0242": {
    planId: "PT-0242",
    templateId: "FP-02",
    dietitianId: DIETITIAN.key,
    kcal: 2200,
    proteinG: 140,
    waterL: 2.5,
    why: B("Rebuild muscle after surgery and lose 4 kg before running", "ابنِ عضلك بعد العملية ونزّل 4 كيلو قبل الجري"),
    meals: [
      { slot: "breakfast", kcal: 520, proteinG: 35, items: B("2 eggs, brown bread, labneh, cucumber", "بيضتين، خبز بر، لبنة، خيار") },
      { slot: "lunch", kcal: 750, proteinG: 50, items: B("Grilled chicken, 1 cup rice, salad, laban", "دجاج مشوي، كوب رز، سلطة، لبن") },
      { slot: "dinner", kcal: 600, proteinG: 40, items: B("Fish, sweet potato, vegetables", "سمك، بطاطا حلوة، خضار") },
    ],
    rules: [
      { tag: B("Daily", "يومي"), title: B("Protein", "البروتين"), text: B("140 g a day · 1.6 g per kg · spread over 5 meals", "140 جم باليوم · 1.6 جم لكل كيلو · على 5 وجبات") },
      { tag: B("Daily", "يومي"), title: B("Water", "الموية"), text: B("2.5 L a day · more on gym days", "2.5 لتر باليوم · أكثر بأيام التمرين") },
      { tag: B("Daily", "يومي"), title: B("Snacks", "السناك"), text: B("Dates and nuts, or Greek yogurt · after exercise", "تمر ومكسرات، أو زبادي يوناني · بعد التمرين") },
      { tag: B("Weekly", "أسبوعي"), title: B("Cut down", "خفّف"), text: B("Soft drinks, fried food and sweets · 1 treat a week", "المشروبات الغازية والمقليات والحلا · مرة بالأسبوع") },
    ],
    checkIns: [
      { date: "2026-10-22", weightKg: 88 },
      { date: "2026-11-05", weightKg: 87.1 },
      { date: "2026-11-19", weightKg: 86.4 },
    ],
    targetKg: 84,
    signedBy: DIETITIAN.key,
    signedAt: T("12:10", "2026-10-22"),
    sentToApp: true,
  },
}

/* ------------------------------------------------------------------ progress reports */

export const REPORTS: Record<string, ProgressReport> = {
  "PT-0242": {
    planId: "PT-0242",
    atSession: 6,
    measures: ["bend", "lag", "pain_rest", "swelling", "unaided", "balance", "koos", "pain_now"],
    summary: B(
      "Good progress after 6 of 12 sessions. Bend, swelling and balance are still below goal. Plan: 6 more sessions, 2 a week, with one-leg strength and balance work. Jogging test at week 12. We ask Bupa to approve sessions 7–12.",
      "تقدّم زين بعد 6 من 12 جلسة. الثني والتورّم والتوازن باقي تحت الهدف. الخطة: 6 جلسات زيادة، جلستين بالأسبوع، مع تمارين قوة وتوازن على رجل وحدة. اختبار الجري الخفيف بالأسبوع 12. نطلب من بوبا توافق على الجلسات 7–12."
    ),
    request: { extraSessions: 6, perWeek: 2 },
    signedBy: "nora",
    code: "8P2-T6N",
    sentTo: [],
  },
}

/* ------------------------------------------------------------------ reports (department) */

export const DEPT_REPORT = {
  sessions: 1236,
  vsLastPct: 5,
  attendance: 91,
  attendanceTarget: 90,
  signedSameDay: 96,
  signedTarget: 95,
  missedPct: 6.2,
  missedTarget: 8,
  reachingGoals: 38,
  plans: 46,
  slow: 5,
  /** Sessions per day, last 2 weeks (Sun–Thu). */
  perDay: [58, 61, 55, 64, 49, 59, 65, 58, 62, 54],
  conditions: [
    { name: B("Lower back pain", "ألم أسفل الظهر"), n: 312 },
    { name: B("Knee (incl. ACL)", "الركبة (مع الصليبي)"), n: 268 },
    { name: B("Neck pain", "ألم الرقبة"), n: 214 },
    { name: B("Shoulder", "الكتف"), n: 198 },
    { name: B("Stroke rehab", "تأهيل بعد الجلطة"), n: 121 },
  ],
  missed: { total: 81, reasons: { forgot: 31, pain: 18, transport: 15, work: 11, insurance: 6 } },
}

/* ------------------------------------------------------------------ new plan */

export type Treatment = { code: string; name: Bi; price: number; area: string[]; per: "once" | "session" }
export const TREATMENTS: Treatment[] = [
  { code: "physio-assess", name: B("Assessment (first visit)", "تقييم (أول زيارة)"), price: 350, area: ["*"], per: "once" },
  { code: "physio-session", name: B("Exercise therapy session", "جلسة علاج بالتمارين"), price: 250, area: ["*"], per: "session" },
  { code: "physio-balance", name: B("Balance and proprioception", "التوازن والإحساس بالمفصل"), price: 200, area: ["ankle", "knee", "neuro"], per: "once" },
  { code: "physio-taping", name: B("Kinesio taping", "شريط لاصق علاجي"), price: 80, area: ["ankle", "knee", "shoulder", "back"], per: "once" },
  { code: "physio-tens", name: B("TENS pain relief", "تخفيف الألم بالكهرباء"), price: 120, area: ["back", "shoulder", "knee"], per: "once" },
  { code: "physio-dry", name: B("Dry needling", "الإبر الجافة"), price: 180, area: ["back", "shoulder"], per: "once" },
  { code: "physio-gait", name: B("Gait training", "تدريب المشي"), price: 220, area: ["neuro", "hip"], per: "once" },
  { code: "physio-pelvic", name: B("Pelvic floor training", "تدريب عضلات الحوض"), price: 260, area: ["women"], per: "once" },
  { code: "physio-peds", name: B("Pediatric play therapy", "علاج باللعب للأطفال"), price: 230, area: ["peds"], per: "once" },
]
export const AREAS = ["ankle", "back", "shoulder", "knee", "hip", "neuro", "peds", "women"] as const
export type PlanArea = (typeof AREAS)[number]
export const PT_ICD10: { code: string; name: Bi }[] = [
  { code: "S93.4", name: B("Ankle sprain", "التواء الكاحل") },
  { code: "M54.5", name: B("Low back pain", "ألم أسفل الظهر") },
  { code: "M54.2", name: B("Neck pain", "ألم الرقبة") },
  { code: "M75.0", name: B("Frozen shoulder", "تيبّس الكتف") },
  { code: "M17.1", name: B("Knee osteoarthritis", "خشونة الركبة") },
  { code: "Z47.89", name: B("Rehab after orthopedic surgery", "تأهيل بعد عملية عظام") },
  { code: "I69.351", name: B("Stroke, one-side weakness", "جلطة مع ضعف جهة") },
  { code: "Q68.0", name: B("Congenital torticollis", "صعر الرقبة الخلقي") },
]
/** Insurer share on a plan when the patient has a payer (design: Tawuniya covers SAR 1,744 of 2,180). */
export const PAYER_SHARE = 0.8

/** Where each therapist works (the session's room when it starts). */
export const THERAPIST_ROOM: Record<string, Bi> = {
  nora: B("Room 2", "غرفة 2"),
  turki: B("Room 3", "غرفة 3"),
  abeer: B("Room 1", "غرفة 1"),
  ola: B("Room 4", "غرفة 4"),
  majed: B("Gym", "الصالة"),
  sami: B("Home visit", "زيارة منزلية"),
}

/** Today's exercises for a session: the warm-up, then the home program (or the area's usual exercises). */
export function sessionExercises(p: Pick<PlanOfCare, "id" | "program">): string[] {
  const home = HOME_PROGRAMS[p.id]?.items.map((x) => x.exerciseCode)
  if (home?.length) return ["EX-001", ...home.slice(0, 2)]
  const text = p.program.map((x) => x.en.toLowerCase()).join(" ")
  if (/shoulder/.test(text)) return ["EX-302", "EX-315", "EX-321"]
  if (/neck|posture|torticollis/.test(text)) return ["EX-205", "EX-208"]
  if (/back|disc|scoliosis|core/.test(text)) return ["EX-220", "EX-230", "EX-208"]
  if (/hip/.test(text)) return ["EX-601", "EX-211"]
  if (/ankle|balance|heel/.test(text)) return ["EX-211", "EX-214"]
  if (/stroke|gait|parkinson/.test(text)) return ["EX-505", "EX-214"]
  if (/natal|pelvic/.test(text)) return ["EX-410"]
  return ["EX-001", "EX-104", "EX-211"]
}
