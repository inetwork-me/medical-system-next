import type { IconName } from "@/components/ds/icon"
import type { Bi } from "@/lib/mock/bi"
import { NABDI_SPECIALTIES, nabdiSpecialty, staffLabelOf } from "@/lib/data/nabdi-specialties"
import { DOCTORS, doctorByName, headOf, staffIn } from "@/modules/doctors/data"

/**
 * Clinics module mock data — figures from design-scripts/clinic_widgets.py (CLINICS, DOCS, QUEUE, ROOMS, PRICES,
 * HOURS, BOARD, REP) and build_clinics.py (KPIS). "Today" on every Clinics screen is Wed 18 Nov 2026, 10:40.
 */
export const CLINICS_TODAY = "2026-11-18"
export const CLINICS_NOW = "10:40"
/** Month figures run from the 1st to today. */
export const MONTH_FROM = "2026-11-01"

export type ClinicStatus = "open" | "busy" | "paused"
/** v13.2: how a clinic can be booked. Home care is home visits only; Physiotherapy is in clinic and at home. */
export type VisitType = "inPerson" | "telehealth" | "home"
/** A regular clinic, or Home care (no rooms; its card counts visits, the nurse on the way and visits left). */
export type ClinicKind = "clinic" | "homecare"
export type TileTone = "info" | "accent" | "success" | "destructive" | "warning" | "muted"
export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat"
export const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]

export type Payer = "cash" | "bupa" | "tawuniya" | "medgulf"
/** Payer columns keep this order everywhere. */
export const PAYERS: Payer[] = ["cash", "bupa", "tawuniya", "medgulf"]

/** Prices in SAR excluding VAT. `pending` = new prices saved with a later "Applies from" date. */
export type Service = {
  id: string
  name: Bi
  code: string
  minutes: number
  prices: Record<Payer, number>
  active: boolean
  pending?: { prices: Record<Payer, number>; from: string }
}
export type RoomStatus = "inUse" | "free" | "cleaning" | "closed"
export type Room = { number: string; type: Bi; status: RoomStatus; occupant?: Bi; since?: string; readyIn?: number; equipment: Bi[] }
export type DoctorTone = "info" | "success" | "neutral"
export type ClinicDoctor = {
  initials: string
  name: Bi
  role: Bi
  days: Bi
  hours: string
  today: { tone: DoctorTone; label: Bi }
  month: number
  rating: string
}
export type BookingRules = {
  slotMin: number
  gapMin: number
  maxDaysAhead: number
  online: boolean
  /** v13.6 · Book through Nabdi (outside booking system). A paused clinic keeps the value but isn't published while paused. */
  nabdi: boolean
  walkIns: boolean
  walkInsPerHour: number
}
export type Closure = { date: string; reason: Bi; kind: "halfDay" | "holiday" }

/** What the real session knows of a clinic that the sample shape has no place for (the clinic page, CLN-03). */
export type LiveClinic = {
  /** The five steps of "Before you open it", from the API (hours stays open until its page is on the API). */
  checklist: Record<ChecklistKey, boolean>
  /** Doctors whose main clinic this is. */
  doctors: number
  /** Rooms; null until Rooms is on the API. */
  rooms: number | null
  /** The head of clinic's doctor id (Book visit preselects them), or null. */
  headId: number | null
  /** The doctor the Settings form shows as head: the head, or the one picked whose first day has not come. */
  pickedHeadId: number | null
  /** The stored floor and wing (null when empty): the Settings form saves them back as they are when its place box is not touched. */
  floor: number | null
  wing: string | null
  /** Why "Offers home visits" cannot be switched (HOM-06): the branch has home visits off, or a Home care clinic, which does nothing else. Null = it can. */
  homeOff: "branch" | "clinic" | null
}

export type Clinic = {
  key: string
  name: Bi
  /** Shorter name for chart axes. */
  short: Bi
  /** Specialty name: the Nabdi specialty's name, or free text when the clinic isn't on Nabdi ("Orthopedics"). */
  specialty: Bi
  /**
   * v15.2 · Nabdi specialty code (lib/data/nabdi-specialties). null = "Not on Nabdi": booked in the system only, and the
   * "Book through Nabdi" switch stays off and disabled.
   */
  specialtyCode: string | null
  icon: IconName
  tone: TileTone
  head: Bi
  headInitials: string
  floor: number
  wing: string
  ext: string
  whatsapp: string
  branch: Bi
  ages: [number, number] | null
  status: ClinicStatus
  /** Paused clinics: back on this day, with the reason shown on the card. */
  pausedUntil?: string
  pauseNote?: Bi
  /** A pause set from Settings: closed from this day until the day before pausedUntil. */
  pausedFrom?: string
  /** Archived from Settings: hidden from the list and from booking. */
  archived?: boolean
  /** Created with New clinic: hidden from booking until the checklist is done. */
  isNew?: boolean
  closesAt: string
  /** Real session: false while the clinic is outside its hours, on a closure or has no hours yet. The sample clinics have none. */
  openNow?: boolean
  doctorCount: number
  roomCount: number
  /** Today: seen, booked, waiting now, average wait (min). */
  today: { seen: number; booked: number; waiting: number; avgWait: number }
  /** This month (1st → today): visits, utilisation %, no-show %, rating, revenue (SAR thousands). */
  month: { visits: number; utilisation: number; noShow: number; rating: string; reviews: number; revenue: number; insuredPct: number; visitsDelta: number; noShowDelta: number }
  doctors: ClinicDoctor[]
  rooms: Room[]
  hours: Record<Weekday, string[]>
  rules: BookingRules
  closures: Closure[]
  services: Service[]
  specialtyTools: { eyes: boolean; dental: boolean }
  /** Set on the real session only (the clinic page reads it); the sample build never sets it. */
  live?: LiveClinic
  /** v13.2: visit types booking offers for this clinic (Home visit also needs Home visits on for the branch). */
  visitTypes: VisitType[]
  /** v13.2: false for Home care (no Rooms tab, not on the Rooms board). */
  hasRooms: boolean
  kind: ClinicKind
}

export const BRANCHES: { key: string; name: Bi }[] = [{ key: "malqa", name: { en: "Riyadh · Al Malqa", ar: "الرياض · الملقا" } }]
const RIYADH: Bi = { en: "Riyadh branch", ar: "فرع الرياض" }

const bi = (en: string, ar: string): Bi => ({ en, ar })

/* ---------------------------------------------------------------- Pediatrics (the clinic every clinic-page screen shows) */
const PEDS_DOCTORS: ClinicDoctor[] = [
  {
    initials: "AZ",
    name: bi("Dr. Ahmed Zaki", "د. أحمد زكي"),
    role: bi("Consultant · head of clinic", "استشاري · رئيس العيادة"),
    days: bi("Sun–Thu", "الأحد–الخميس"),
    hours: "08:00–16:00",
    today: { tone: "info", label: bi("In session · Room 101", "مع مريض · غرفة 101") },
    month: 412,
    rating: "4.8",
  },
  {
    initials: "LS",
    name: bi("Dr. Lama Al-Saud", "د. لمى آل سعود"),
    role: bi("Specialist", "أخصائية"),
    days: bi("Sun–Thu", "الأحد–الخميس"),
    hours: "14:00–22:00",
    today: { tone: "success", label: bi("Available", "متاحة") },
    month: 356,
    rating: "4.9",
  },
  {
    initials: "YK",
    name: bi("Dr. Yasser Kamal", "د. ياسر كمال"),
    role: bi("Specialist", "أخصائي"),
    days: bi("Sat–Wed", "السبت–الأربعاء"),
    hours: "08:00–16:00",
    today: { tone: "neutral", label: bi("On break · back 1:30 PM", "استراحة · يرجع 1:30 م") },
    month: 280,
    rating: "4.6",
  },
]

const PEDS_ROOMS: Room[] = [
  {
    number: "101",
    type: bi("Consultation", "كشف"),
    status: "inUse",
    occupant: bi("Dr. Ahmed Zaki", "د. أحمد زكي"),
    since: "10:20",
    equipment: [bi("Exam bed", "سرير كشف"), bi("Otoscope", "منظار أذن"), bi("Baby scale", "ميزان أطفال")],
  },
  { number: "102", type: bi("Consultation", "كشف"), status: "free", equipment: [bi("Exam bed", "سرير كشف"), bi("Otoscope", "منظار أذن")] },
  { number: "103", type: bi("Procedures", "إجراءات"), status: "cleaning", readyIn: 5, equipment: [bi("Nebulizer", "جهاز بخار"), bi("Oxygen", "أكسجين")] },
  {
    number: "104",
    type: bi("Vaccination", "تطعيمات"),
    status: "inUse",
    occupant: bi("Nurse Huda", "الممرضة هدى"),
    since: "10:32",
    equipment: [bi("Vaccine fridge", "ثلاجة لقاحات"), bi("Baby scale", "ميزان أطفال")],
  },
]

const svc = (id: string, name: Bi, code: string, minutes: number, cash: number, bupa: number, tawuniya: number, medgulf: number): Service => ({
  id,
  name,
  code,
  minutes,
  prices: { cash, bupa, tawuniya, medgulf },
  active: true,
})

const PEDS_SERVICES: Service[] = [
  svc("peds-new", bi("New patient consultation", "كشف مريض جديد"), "99203", 20, 350, 300, 290, 310),
  svc("peds-fu", bi("Follow-up visit", "زيارة متابعة"), "99213", 15, 250, 220, 210, 220),
  svc("peds-urgent", bi("Urgent visit", "زيارة مستعجلة"), "99214", 20, 400, 350, 340, 360),
  svc("peds-vacc", bi("Vaccination · per dose", "تطعيم · للجرعة"), "90460", 10, 120, 100, 100, 100),
  svc("peds-neb", bi("Nebulizer session", "جلسة بخار"), "94640", 15, 150, 130, 125, 130),
  svc("peds-growth", bi("Growth & development check", "فحص النمو والتطور"), "96110", 30, 300, 260, 250, 260),
  svc("peds-tele", bi("Telehealth follow-up", "متابعة عن بُعد"), "99442", 15, 200, 180, 170, 180),
]

const DAY = ["08:00–14:00", "16:00–22:00"]
const PEDS_HOURS: Record<Weekday, string[]> = { sun: DAY, mon: DAY, tue: DAY, wed: DAY, thu: ["08:00–14:00", "16:00–20:00"], fri: [], sat: ["16:00–22:00"] }
// Other clinics also run Saturday mornings (Appointments: Dr. Khaled Mansour and Dr. Sami Odeh work Saturdays 09–13).
const STD_HOURS: Record<Weekday, string[]> = { sun: DAY, mon: DAY, tue: DAY, wed: DAY, thu: DAY, fri: [], sat: DAY }
const STD_RULES: BookingRules = { slotMin: 15, gapMin: 5, maxDaysAhead: 30, online: true, nabdi: true, walkIns: true, walkInsPerHour: 2 }
/** Visit length + gap = the Appointments slot of the clinic's doctors (Pediatrics 15 + 5 = Dr. Ahmed Zaki's 20 min). */
const RULES: Record<string, Partial<BookingRules>> = {
  cardio: { slotMin: 25 },
  dental: { slotMin: 40 },
  // Home visits need the address flow, so Home care starts with Nabdi off (v13.6).
  homecare: { nabdi: false },
  // v15.2: Orthopedics isn't a Nabdi specialty, so it can't be listed there.
  ortho: { slotMin: 25, nabdi: false },
  er: { slotMin: 10, gapMin: 0, walkInsPerHour: 8 },
  psych: { slotMin: 40 },
  nsurg: { slotMin: 25 },
  cts: { slotMin: 25 },
}

/** Appointments doctors (data shared with that module) → their clinic. */
export const APPT_DOCTOR_CLINIC: Record<string, string> = { az: "peds", so: "dental", km: "cardio", hf: "ortho" }
const STD_CLOSURES: Closure[] = [
  { date: "2026-12-01", reason: bi("Staff training · until 12 PM", "تدريب الموظفين · لين 12 الظهر"), kind: "halfDay" },
  { date: "2027-02-22", reason: bi("Founding Day", "يوم التأسيس"), kind: "holiday" },
]

/* ---------------------------------------------------------------- rooms board (design BOARD) */
type BoardRoom = { number: string; status: RoomStatus; clinic: string }
const board = (rows: [string, RoomStatus, string][]): BoardRoom[] => rows.map(([number, status, clinic]) => ({ number, status, clinic }))
export const BOARD: { floor: number; rooms: BoardRoom[] }[] = [
  {
    // v15.2: ground floor rooms are numbered G01…
    floor: 0,
    rooms: board([
      ["G01", "inUse", "er"],
      ["G02", "inUse", "er"],
      ["G03", "free", "er"],
      ["G04", "cleaning", "er"],
      ["G10", "inUse", "alt"],
      ["G11", "free", "alt"],
    ]),
  },
  {
    floor: 1,
    rooms: board([
      ["101", "inUse", "peds"],
      ["102", "free", "peds"],
      ["103", "cleaning", "peds"],
      ["104", "inUse", "peds"],
      ["110", "inUse", "internal"],
      ["111", "inUse", "internal"],
      ["112", "free", "internal"],
      ["113", "inUse", "internal"],
      ["120", "inUse", "ortho"],
      ["121", "free", "ortho"],
      ["130", "inUse", "physio"],
      ["131", "free", "physio"],
      ["140", "inUse", "nut"],
      ["141", "inUse", "fm"],
      ["142", "inUse", "fm"],
      ["143", "free", "fm"],
      ["150", "inUse", "pain"],
      ["151", "inUse", "ger"],
      ["152", "free", "sport"],
      ["153", "inUse", "endo"],
      ["154", "free", "endo"],
      ["160", "inUse", "ot"],
      ["161", "inUse", "slp"],
    ]),
  },
  {
    floor: 2,
    rooms: board([
      ["201", "inUse", "dental"],
      ["202", "inUse", "dental"],
      ["203", "inUse", "dental"],
      ["204", "cleaning", "dental"],
      ["205", "free", "dental"],
      ["210", "inUse", "eyes"],
      ["211", "inUse", "eyes"],
      ["220", "inUse", "obgyn"],
      ["221", "free", "obgyn"],
      ["222", "cleaning", "obgyn"],
      ["230", "inUse", "gi"],
      ["231", "free", "gi"],
      ["232", "inUse", "onc"],
      ["233", "inUse", "rheum"],
      ["240", "free", "id"],
      ["241", "inUse", "uro"],
      ["242", "cleaning", "uro"],
    ]),
  },
  {
    floor: 3,
    rooms: board([
      ["301", "inUse", "cardio"],
      ["302", "inUse", "cardio"],
      ["303", "free", "cardio"],
      ["310", "inUse", "derma"],
      ["311", "free", "derma"],
      ["320", "closed", "ent"],
      ["321", "closed", "ent"],
      ["330", "inUse", "neuro"],
      ["331", "free", "nsurg"],
      ["332", "inUse", "cts"],
      ["333", "inUse", "chest"],
      ["334", "free", "chest"],
      ["335", "inUse", "vasc"],
      ["340", "inUse", "gs"],
      ["341", "free", "gs"],
    ]),
  },
  {
    floor: 4,
    rooms: board([
      ["401", "inUse", "psych"],
      ["402", "free", "psych"],
    ]),
  },
]

/** Floor of a room number: "G01" is the ground floor (0), "305" floor 3. */
export const floorOfRoom = (number: string) => (/^g/i.test(number) ? 0 : Number(number[0]))

/* ---------------------------------------------------------------- other clinics' details (derived; the design details Pediatrics only) */
/** Each clinic's doctors after the head, from the shared roster (Doctors module). */
const OTHER_DOCTORS: Record<string, Bi[]> = Object.fromEntries(
  [...new Set([...DOCTORS.map((d) => d.clinic), "homecare"])].map((k) => [k, staffIn(k).filter((d) => d.headOf !== k).map((d) => d.name)])
)

function doctorsOf(key: string, head: Bi, status: ClinicStatus): ClinicDoctor[] {
  const rooms = roomsOf(key)
  return [head, ...(OTHER_DOCTORS[key] ?? [])].map((name, i) => {
    const she = doctorByName(name.en)?.female ?? false
    const room = rooms[i]?.number
    const today: ClinicDoctor["today"] =
      status === "paused"
        ? { tone: "neutral", label: bi("On leave", "في إجازة") }
        : i % 3 === 0 && room
          ? { tone: "info", label: bi(`In session · Room ${room}`, `مع مريض · غرفة ${room}`) }
          : i % 3 === 1
            ? { tone: "success", label: bi("Available", she ? "متاحة" : "متاح") }
            : { tone: "neutral", label: bi("On break · back 1:30 PM", she ? "استراحة · ترجع 1:30 م" : "استراحة · يرجع 1:30 م") }
    const roster = doctorByName(name.en)
    // Nurses and therapists keep their own title ("Home-care nurse", "Physiotherapist").
    const staffTitle = roster?.staffRole && roster.staffRole !== "doctor" ? roster.title : null
    return {
      initials: roster?.initials ?? initialsOf(name.en),
      name,
      role: staffTitle
        ? i === 0
          ? bi(`${staffTitle.en} · head of clinic`, `${staffTitle.ar} · ${she ? "رئيسة العيادة" : "رئيس العيادة"}`)
          : staffTitle
        : i === 0
          ? bi("Consultant · head of clinic", she ? "استشارية · رئيسة العيادة" : "استشاري · رئيس العيادة")
          : bi("Specialist", she ? "أخصائية" : "أخصائي"),
      days: i % 2 ? bi("Sat–Wed", "السبت–الأربعاء") : bi("Sun–Thu", "الأحد–الخميس"),
      hours: i % 2 ? "14:00–22:00" : "08:00–16:00",
      today,
      month: 380 - i * 47,
      rating: ["4.8", "4.7", "4.9", "4.6"][i % 4],
    }
  })
}

const ROOM_TYPE: Record<string, [Bi, Bi[]]> = {
  dental: [bi("Dental chair", "كرسي أسنان"), [bi("Dental unit", "وحدة أسنان"), bi("X-ray sensor", "حساس أشعة")]],
  eyes: [bi("Eye exam", "فحص عيون"), [bi("Slit lamp", "مصباح شقي"), bi("Eye chart", "لوحة نظر")]],
  cardio: [bi("Consultation", "كشف"), [bi("ECG", "جهاز تخطيط"), bi("Exam bed", "سرير كشف")]],
  ent: [bi("Consultation", "كشف"), [bi("Endoscope", "منظار"), bi("Exam chair", "كرسي كشف")]],
  gi: [bi("Endoscopy", "مناظير"), [bi("Endoscope", "منظار"), bi("Exam bed", "سرير كشف")]],
  er: [bi("Emergency bay", "سرير طوارئ"), [bi("Monitor", "جهاز مراقبة"), bi("Oxygen", "أكسجين"), bi("Defibrillator", "جهاز صدمات")]],
  chest: [bi("Consultation", "كشف"), [bi("Spirometer", "جهاز قياس التنفس"), bi("Exam bed", "سرير كشف")]],
  nut: [bi("Consultation", "استشارة"), [bi("Body composition scale", "ميزان تحليل الجسم")]],
  ot: [bi("Therapy room", "غرفة علاج"), [bi("Hand therapy kit", "أدوات تأهيل اليد")]],
  slp: [bi("Therapy room", "غرفة علاج"), [bi("Speech mirror", "مراية تخاطب")]],
  psych: [bi("Consultation", "استشارة"), [bi("Quiet room", "غرفة هادية")]],
  alt: [bi("Cupping room", "غرفة حجامة"), [bi("Cupping set", "أدوات حجامة"), bi("Treatment bed", "سرير علاج")]],
}
const DEFAULT_ROOM: [Bi, Bi[]] = [bi("Consultation", "كشف"), [bi("Exam bed", "سرير كشف")]]

function roomsOf(key: string): Room[] {
  const [type, equipment] = ROOM_TYPE[key] ?? DEFAULT_ROOM
  return BOARD.flatMap((f) => f.rooms)
    .filter((r) => r.clinic === key)
    .map((r) => ({
      number: r.number,
      type,
      status: r.status,
      equipment,
      ...(r.status === "inUse" ? { since: "10:15" } : {}),
      ...(r.status === "cleaning" ? { readyIn: 5 } : {}),
    }))
}

const SERVICES_BY_CLINIC: Record<string, Service[]> = {
  dental: [
    svc("dental-clean", bi("Cleaning & check-up", "تنظيف وكشف"), "D1120", 45, 400, 320, 300, 330),
    svc("dental-rc", bi("Root canal · molar", "علاج عصب · ضرس"), "D3330", 90, 1800, 1440, 1400, 1500),
  ],
  eyes: [svc("eyes-move", bi("Eye movement exam", "فحص حركة العين"), "92060", 30, 450, 380, 360, 390)],
  cardio: [
    svc("cardio-ecg", bi("ECG", "تخطيط القلب"), "93000", 15, 200, 170, 160, 175),
    svc("cardio-echo", bi("Echocardiogram", "إيكو القلب"), "93306", 40, 950, 800, 780, 820),
  ],
  gi: [svc("gi-scope", bi("Upper endoscopy", "منظار علوي"), "43235", 30, 1600, 1350, 1300, 1400)],
  er: [svc("er-triage", bi("Emergency visit", "زيارة طوارئ"), "99284", 30, 450, 400, 390, 410)],
}
/**
 * v15.2: Nabdi's service chips are services, not clinics — injections and IV fluids, dressing, vaccinations, medical
 * solutions, surgical procedures and consultation — under General internal medicine and Family medicine.
 */
const NABDI_SERVICES = (key: string): Service[] => [
  svc(`${key}-inj`, bi("Medication, injections and IV fluids", "إعطاء الأدوية والحقن والمحاليل"), "96372", 20, 120, 100, 95, 100),
  svc(`${key}-dress`, bi("Dressing", "ضماد"), "97597", 20, 150, 130, 125, 130),
  svc(`${key}-vacc`, bi("Vaccinations", "تطعيمات"), "90471", 10, 120, 100, 100, 100),
  svc(`${key}-sol`, bi("Medical solutions", "محاليل طبية"), "96360", 45, 220, 190, 180, 190),
  svc(`${key}-minor`, bi("Minor surgical procedure", "إجراء جراحي بسيط"), "10060", 30, 600, 520, 500, 530),
  svc(`${key}-consult`, bi("Consultation", "استشارة"), "99242", 20, 300, 260, 250, 260),
]
SERVICES_BY_CLINIC.internal = NABDI_SERVICES("internal")
SERVICES_BY_CLINIC.fm = NABDI_SERVICES("fm")
/** v13.2: Physiotherapy and Home care have their own services (no generic consultation). Home visits add the distance fee band. */
const OWN_SERVICES: Record<string, Service[]> = {
  physio: [
    svc("physio-assess", bi("Physio assessment", "تقييم علاج طبيعي"), "97161", 60, 300, 260, 250, 260),
    svc("physio-session", bi("Physio session", "جلسة علاج طبيعي"), "97110", 45, 250, 220, 210, 220),
  ],
  homecare: [
    svc("homecare-flu", bi("Flu vaccine at home", "لقاح الإنفلونزا بالبيت"), "90688", 15, 90, 90, 90, 90),
    svc("homecare-child-vacc", bi("Child vaccines at home", "تطعيمات الأطفال بالبيت"), "90460", 15, 70, 70, 70, 70),
    svc("homecare-wound", bi("Wound dressing", "غيار جروح"), "97597", 30, 150, 130, 125, 130),
    svc("homecare-physio", bi("Physio session at home", "جلسة علاج طبيعي بالبيت"), "97110", 45, 300, 260, 250, 260),
  ],
}
function servicesOf(key: string): Service[] {
  if (OWN_SERVICES[key]) return OWN_SERVICES[key]
  return [
    svc(`${key}-new`, bi("New patient consultation", "كشف مريض جديد"), "99203", 20, 350, 300, 290, 310),
    svc(`${key}-fu`, bi("Follow-up visit", "زيارة متابعة"), "99213", 15, 250, 220, 210, 220),
    ...(SERVICES_BY_CLINIC[key] ?? []),
  ]
}

/* ---------------------------------------------------------------- the 9 clinics */
type Row = [
  key: string,
  icon: IconName,
  name: Bi,
  short: Bi,
  specialty: Bi,
  tone: TileTone,
  head: Bi,
  docs: number,
  rooms: number,
  seen: number,
  booked: number,
  waiting: number,
  wait: number,
  status: ClinicStatus,
  floor: number,
  wing: string,
  ext: string,
  // REP: visits, utilisation, no-show, revenue (K)
  rep: [number, number, number, number],
]

const HEAD = (clinic: string) => headOf(clinic)!.name

const ROWS: Row[] = [
  // v15.2: names match Nabdi's specialties (same ids, all history kept). Specialty codes are in CODES below.
  ["peds", "happyemoji", bi("Pediatrics & newborns", "طب الأطفال وحديثي الولادة"), bi("Peds", "أطفال"), bi("Pediatrics & newborns", "طب الأطفال وحديثي الولادة"), "info", HEAD("peds"), 3, 4, 42, 56, 4, 11, "open", 1, "A", "1120", [1048, 82, 5.8, 312]],
  ["dental", "health", bi("Dentistry", "طب الأسنان"), bi("Dental", "أسنان"), bi("Dentistry", "طب الأسنان"), "accent", HEAD("dental"), 4, 5, 31, 38, 3, 9, "open", 2, "B", "1210", [702, 88, 4.1, 486]],
  ["eyes", "eye", bi("Ophthalmology", "طب وجراحة العيون"), bi("Eyes", "عيون"), bi("Ophthalmology", "طب وجراحة العيون"), "success", HEAD("eyes"), 2, 3, 18, 24, 2, 14, "open", 2, "A", "1230", [418, 74, 6.2, 168]],
  ["cardio", "heart", bi("Heart & blood vessels", "القلب والأوعية الدموية"), bi("Heart", "قلب"), bi("Heart & blood vessels", "القلب والأوعية الدموية"), "destructive", HEAD("cardio"), 2, 3, 22, 26, 6, 23, "busy", 3, "A", "1310", [506, 91, 3.9, 402]],
  ["internal", "health", bi("General internal medicine", "الباطنة العامة"), bi("Internal", "باطنة"), bi("General internal medicine", "الباطنة العامة"), "accent", HEAD("internal"), 4, 5, 48, 60, 5, 15, "open", 1, "B", "1140", [1210, 79, 7.4, 338]],
  ["derma", "brush-2", bi("Dermatology & beauty", "الجلدية وجراحات التجميل"), bi("Derma", "جلدية"), bi("Dermatology & beauty", "الجلدية وجراحات التجميل"), "warning", HEAD("derma"), 2, 2, 19, 22, 1, 8, "open", 3, "B", "1330", [455, 85, 5.1, 221]],
  ["ortho", "activity", bi("Orthopedics", "العظام"), bi("Ortho", "عظام"), bi("Orthopedics", "العظام"), "info", HEAD("ortho"), 2, 3, 14, 20, 2, 12, "open", 1, "C", "1160", [330, 68, 6.8, 190]],
  ["obgyn", "lovely", bi("Women & childbirth", "النساء والولادة"), bi("Women", "نساء"), bi("Women & childbirth", "النساء والولادة"), "destructive", HEAD("obgyn"), 3, 4, 25, 30, 3, 10, "open", 2, "C", "1250", [590, 81, 4.4, 260]],
  ["ent", "sound", bi("Nose, ear & throat", "الأنف والأذن والحنجرة"), bi("ENT", "أنف وأذن"), bi("Nose, ear & throat", "الأنف والأذن والحنجرة"), "muted", HEAD("ent"), 1, 2, 0, 0, 0, 0, "paused", 3, "C", "1350", [96, 22, 0, 31]],
  // v13.2 (Figma · Clinics list): Physiotherapy (in clinic and at home) and Home care (home visits only, no rooms).
  // Home care's "today" counts visits: seen = done 6 of 9, waiting = the nurse on the way (1), avgWait = visits left (3).
  ["physio", "weight", bi("Physiotherapy", "العلاج الطبيعي"), bi("Physio", "علاج طبيعي"), bi("Physiotherapy", "العلاج الطبيعي"), "info", HEAD("physio"), 2, 2, 12, 18, 2, 7, "open", 1, "C", "1170", [384, 83, 4.6, 104]],
  ["homecare", "house-2", bi("Home healthcare", "الرعاية الصحية المنزلية"), bi("Home care", "منزلية"), bi("Home healthcare", "الرعاية الصحية المنزلية"), "info", HEAD("homecare"), 2, 0, 6, 9, 1, 3, "open", 0, "", "1180", [168, 72, 2.4, 41]],
  // v15.2 (Figma · Clinics list, 33 clinics): the 22 Nabdi specialties the centre didn't have yet, in Figma's order.
  ["gi", "scan", bi("Digestive system, liver & endoscopy", "الجهاز الهضمي والكبد والمناظير"), bi("Digestive", "هضمي"), bi("", ""), "success", HEAD("gi"), 2, 2, 11, 16, 2, 13, "open", 2, "B", "1260", [312, 80, 4.8, 214]],
  ["neuro", "record-circle", bi("Brain & nerves", "المخ والأعصاب"), bi("Neuro", "أعصاب"), bi("", ""), "muted", HEAD("neuro"), 1, 1, 9, 14, 1, 9, "open", 3, "B", "1360", [268, 77, 5.2, 156]],
  ["nsurg", "activity", bi("Brain, nerve & spine surgery", "جراحة المخ والأعصاب والعمود الفقري"), bi("Neurosurgery", "جراحة أعصاب"), bi("", ""), "info", HEAD("nsurg"), 1, 1, 5, 8, 1, 16, "open", 3, "B", "1370", [142, 71, 3.6, 238]],
  ["cts", "heart", bi("Heart & chest surgery", "جراحة القلب والصدر"), bi("Heart surgery", "جراحة قلب"), bi("", ""), "destructive", HEAD("cts"), 1, 1, 4, 6, 1, 12, "open", 3, "A", "1320", [104, 66, 3.1, 226]],
  ["onc", "chart-2", bi("Blood diseases & tumors", "أمراض الدم والأورام"), bi("Oncology", "أورام"), bi("", ""), "destructive", HEAD("onc"), 1, 1, 7, 10, 1, 11, "open", 2, "A", "1240", [196, 78, 2.9, 188]],
  ["id", "warning-2", bi("Infectious diseases", "الأمراض المعدية"), bi("Infectious", "معدية"), bi("", ""), "muted", HEAD("id"), 1, 1, 6, 9, 0, 6, "open", 2, "C", "1270", [172, 69, 5.5, 96]],
  ["nut", "clipboard-text", bi("Therapeutic nutrition", "التغذية العلاجية"), bi("Nutrition", "تغذية"), bi("", ""), "warning", HEAD("nut"), 2, 1, 14, 18, 2, 8, "open", 1, "C", "1190", [384, 84, 6.1, 92]],
  ["gs", "health", bi("General surgery", "الجراحة العامة"), bi("Surgery", "جراحة"), bi("", ""), "info", HEAD("gs"), 2, 2, 13, 18, 2, 14, "open", 3, "C", "1380", [352, 82, 4.2, 298]],
  ["rheum", "category", bi("Rheumatism & immunity", "الروماتيزم والمناعة"), bi("Rheum", "روماتيزم"), bi("", ""), "success", HEAD("rheum"), 1, 1, 8, 12, 1, 10, "open", 2, "B", "1280", [228, 76, 4.9, 124]],
  ["chest", "sound", bi("Chest & respiratory system", "الصدر والجهاز التنفسي"), bi("Chest", "صدرية"), bi("", ""), "info", HEAD("chest"), 2, 2, 15, 20, 2, 12, "open", 3, "A", "1340", [402, 81, 5.0, 176]],
  ["fm", "people", bi("Family medicine", "طب الأسرة"), bi("Family", "أسرة"), bi("", ""), "info", HEAD("fm"), 3, 3, 36, 44, 4, 10, "open", 1, "A", "1110", [946, 86, 6.4, 284]],
  ["pain", "health", bi("Pain medicine", "طب الألم"), bi("Pain", "ألم"), bi("", ""), "warning", HEAD("pain"), 1, 1, 6, 10, 1, 9, "open", 1, "B", "1150", [176, 72, 5.8, 118]],
  ["er", "warning-2", bi("Emergency & intensive care", "طب الطوارئ والعناية المركزة"), bi("Emergency", "طوارئ"), bi("", ""), "destructive", HEAD("er"), 4, 4, 27, 40, 3, 6, "open", 0, "A", "1100", [1186, 88, 1.2, 412]],
  ["ger", "profile-2user", bi("Geriatric medicine", "طب كبار السن"), bi("Geriatrics", "كبار السن"), bi("", ""), "info", HEAD("ger"), 1, 1, 10, 14, 1, 12, "open", 1, "B", "1155", [264, 79, 4.4, 102]],
  ["sport", "weight", bi("Sports medicine", "الطب الرياضي"), bi("Sports", "رياضي"), bi("", ""), "success", HEAD("sport"), 1, 1, 7, 12, 0, 5, "open", 1, "C", "1175", [214, 70, 6.3, 98]],
  ["uro", "health", bi("Kidneys & urinary tract", "الكلى والمسالك البولية"), bi("Urology", "مسالك"), bi("", ""), "success", HEAD("uro"), 2, 2, 12, 16, 2, 11, "open", 2, "A", "1245", [336, 80, 4.7, 202]],
  ["endo", "chart-2", bi("Endocrine glands & diabetes", "الغدد الصماء والسكري"), bi("Endocrine", "غدد"), bi("", ""), "warning", HEAD("endo"), 2, 2, 19, 24, 3, 13, "open", 1, "B", "1165", [548, 85, 5.6, 196]],
  ["vasc", "heart", bi("Blood vessels", "الأوعية الدموية"), bi("Vascular", "أوعية"), bi("", ""), "destructive", HEAD("vasc"), 1, 1, 6, 9, 1, 10, "open", 3, "A", "1325", [168, 73, 4.0, 152]],
  ["ot", "category", bi("Occupational therapy", "العلاج الوظيفي"), bi("OT", "علاج وظيفي"), bi("", ""), "info", HEAD("ot"), 2, 1, 9, 12, 1, 6, "open", 1, "C", "1185", [256, 82, 3.8, 64]],
  ["slp", "message-question", bi("Speech & language therapy", "علاج النطق واللغة والبلع"), bi("Speech", "نطق"), bi("", ""), "info", HEAD("slp"), 2, 1, 8, 10, 1, 5, "open", 1, "C", "1195", [228, 84, 4.1, 58]],
  ["psych", "message", bi("Psychiatry & mental health", "الطب النفسي والصحة النفسية"), bi("Psychiatry", "نفسية"), bi("", ""), "success", HEAD("psych"), 2, 2, 11, 14, 1, 9, "open", 4, "A", "1410", [302, 83, 7.2, 186]],
  ["alt", "glass", bi("Cupping & alternative medicine", "الحجامة والطب البديل"), bi("Cupping", "حجامة"), bi("", ""), "warning", HEAD("alt"), 2, 2, 8, 12, 1, 7, "open", 0, "B", "1105", [236, 78, 3.4, 72]],
]
/** v15.2 · each clinic's Nabdi specialty (lib/data/nabdi-specialties). Orthopedics isn't on Nabdi (null). */
const CODES: Record<string, string | null> = {
  peds: "MED-PEDS",
  dental: "DEN",
  eyes: "MED-OPH",
  cardio: "MED-CARD",
  internal: "MED-INT",
  derma: "DERM",
  ortho: null,
  obgyn: "MED-OBGYN",
  ent: "MED-ENT",
  physio: "PT",
  homecare: "HHC",
  gi: "MED-GI",
  neuro: "MED-NEURO",
  nsurg: "MED-NSURG",
  cts: "MED-CTS",
  onc: "MED-ONC",
  id: "MED-ID",
  nut: "MED-NUT",
  gs: "MED-GS",
  rheum: "MED-RHEUM",
  chest: "MED-CHEST",
  fm: "MED-FM",
  pain: "MED-PAIN",
  er: "MED-ER",
  ger: "MED-GER",
  sport: "MED-SPORT",
  uro: "MED-URO",
  endo: "MED-ENDO",
  vasc: "MED-VASC",
  ot: "OT",
  slp: "SLP",
  psych: "PSY",
  alt: "ALT",
}
/** Clinics added in v15.2: their lead's initials come from the roster (Figma: BS, RH, FZ…). */
const V152 = new Set(["gi", "neuro", "nsurg", "cts", "onc", "id", "nut", "gs", "rheum", "chest", "fm", "pain", "er", "ger", "sport", "uro", "endo", "vasc", "ot", "slp", "psych", "alt"])

/** v13.2: visit types each clinic offers (Dental is in clinic only). Emergency and the hands-on therapies are in person only. */
const VISIT_TYPES: Record<string, VisitType[]> = {
  dental: ["inPerson"],
  physio: ["inPerson", "home"],
  homecare: ["home"],
  er: ["inPerson"],
  gs: ["inPerson"],
  nsurg: ["inPerson"],
  cts: ["inPerson"],
  alt: ["inPerson"],
  ot: ["inPerson"],
}
/** Emergency & intensive care is open around the clock, every day. */
const ALL_DAY = ["00:00–24:00"]
const ER_HOURS: Record<Weekday, string[]> = { sun: ALL_DAY, mon: ALL_DAY, tue: ALL_DAY, wed: ALL_DAY, thu: ALL_DAY, fri: ALL_DAY, sat: ALL_DAY }
/** Open 24 hours (its status reads "Open · 24 hours"). */
export const isAllDay = (c: Pick<Clinic, "hours">) => WEEKDAYS.every((d) => c.hours[d].length === 1 && c.hours[d][0] === ALL_DAY[0])
/** Home care runs visits 8 AM–8 PM, Sunday to Thursday. */
const VISIT_DAY = ["08:00–20:00"]
const HOMECARE_HOURS: Record<Weekday, string[]> = { sun: VISIT_DAY, mon: VISIT_DAY, tue: VISIT_DAY, wed: VISIT_DAY, thu: VISIT_DAY, fri: [], sat: [] }

const initialsOf = (name: string) =>
  name
    .replace(/^Dr\. /, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()

export const CLINICS: Clinic[] = ROWS.map(([key, icon, name, short, specialty, tone, head, docs, rooms, seen, booked, waiting, wait, status, floor, wing, ext, rep]) => {
  const peds = key === "peds"
  const code = CODES[key] ?? null
  const nabdi = nabdiSpecialty(code)
  return {
    key,
    name,
    short,
    specialty: nabdi ? bi(nabdi.nameEn, nabdi.nameAr) : specialty,
    specialtyCode: code,
    icon,
    tone,
    head,
    // Nurses and therapists use their roster initials (Figma: HQ, BH); doctors keep the card's initials.
    headInitials:
      V152.has(key) || (doctorByName(head.en)?.staffRole ?? "doctor") !== "doctor" ? doctorByName(head.en)!.initials : initialsOf(head.en),
    floor,
    wing,
    ext,
    whatsapp: `+966 11 520 ${ext}`,
    branch: RIYADH,
    ages: peds ? [0, 14] : null,
    status,
    ...(status === "paused"
      ? {
          pausedUntil: "2026-11-20",
          pauseNote: bi("Dr. Tariq is on leave. 12 bookings moved to 20–24 Nov.", "د. طارق في إجازة، وانتقلت 12 حجوزات لـ 20–24 نوفمبر."),
        }
      : {}),
    closesAt: key === "homecare" ? "20:00" : key === "er" ? "24:00" : "22:00",
    doctorCount: docs,
    roomCount: roomsOf(key).length || rooms,
    today: { seen, booked, waiting, avgWait: wait },
    month: {
      visits: rep[0],
      utilisation: rep[1],
      noShow: rep[2],
      rating: peds ? "4.7" : "4.6",
      reviews: peds ? 312 : Math.round(rep[0] * 0.3),
      revenue: rep[3],
      insuredPct: 62,
      visitsDelta: 6,
      noShowDelta: -0.9,
    },
    doctors: peds ? PEDS_DOCTORS : doctorsOf(key, head, status),
    rooms: peds ? PEDS_ROOMS : roomsOf(key),
    hours: peds ? PEDS_HOURS : key === "homecare" ? HOMECARE_HOURS : key === "er" ? ER_HOURS : STD_HOURS,
    rules: { ...STD_RULES, ...RULES[key] },
    closures: STD_CLOSURES,
    services: peds ? PEDS_SERVICES : servicesOf(key),
    specialtyTools: { eyes: key === "eyes", dental: key === "dental" },
    visitTypes: VISIT_TYPES[key] ?? ["inPerson", "telehealth"],
    hasRooms: key !== "homecare",
    kind: key === "homecare" ? "homecare" : "clinic",
  }
})

export const clinicByKey = (key: string) => CLINICS.find((c) => c.key === key)

/* ---------------------------------------------------------------- today: next in line, patients by hour */
export type QueueState = "waiting" | "checkedIn" | "booked"
export type QueueItem = { time: string; patient: Bi; reason: Bi; state: QueueState; waited?: number }

const PEDS_QUEUE: QueueItem[] = [
  { time: "10:40", patient: bi("Lina Haddad", "لينا حداد"), reason: bi("Follow-up", "متابعة"), state: "waiting", waited: 18 },
  { time: "10:50", patient: bi("Omar Al-Harbi", "عمر الحربي"), reason: bi("Vaccination", "تطعيم"), state: "waiting", waited: 9 },
  { time: "11:00", patient: bi("Sara Ahmed", "سارة أحمد"), reason: bi("New patient", "مريض جديد"), state: "checkedIn" },
  { time: "11:15", patient: bi("Fahad Al-Dosari", "فهد الدوسري"), reason: bi("Asthma follow-up", "متابعة الربو"), state: "booked" },
]
const PATIENT_POOL: Bi[] = [
  bi("Noura Al-Saleh", "نورة الصالح"),
  bi("Yousef Al-Amri", "يوسف العمري"),
  bi("Maha Khalil", "مها خليل"),
  bi("Abdullah Al-Faraj", "عبدالله الفرج"),
  bi("Reem Saad", "ريم سعد"),
  bi("Hamad Al-Ali", "حمد العلي"),
  bi("Dana Al-Harbi", "دانة الحربي"),
]
const REASONS: Bi[] = [bi("Follow-up", "متابعة"), bi("New patient", "مريض جديد"), bi("Check-up", "كشف دوري")]

/** Next in line: the patients waiting now (longest first), then the next booking. */
export function queueOf(c: Clinic): QueueItem[] {
  if (c.key === "peds") return PEDS_QUEUE
  if (c.status === "paused" || !c.today.booked) return []
  const n = Math.min(c.today.waiting, 3)
  const seed = c.key.length
  const at = (i: number) => {
    const m = 10 * 60 + 40 + i * 10
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`
  }
  const pick = (i: number) => ({ patient: PATIENT_POOL[(seed + i) % PATIENT_POOL.length], reason: REASONS[(seed + i) % REASONS.length] })
  return [
    ...Array.from({ length: n }, (_, i): QueueItem => ({ time: at(i), ...pick(i), state: "waiting", waited: Math.max(2, c.today.avgWait + 6 - i * 7) })),
    { time: at(n), ...pick(n), state: "booked" },
  ]
}

/** Clinic hours on the flow chart: 8 AM → 9 PM. */
export const FLOW_HOURS = Array.from({ length: 14 }, (_, i) => 8 + i)
const PEDS_FLOW = [3, 6, 7, 6, 5, 2, 0, 0, 4, 5, 3, 1, 0, 0]
/** Patients by hour today (seen so far + booked). Other clinics follow the Pediatrics profile scaled to their bookings. */
export function flowOf(c: Clinic): number[] {
  if (c.key === "peds") return PEDS_FLOW
  const total = PEDS_FLOW.reduce((s, v) => s + v, 0)
  return PEDS_FLOW.map((v) => Math.round((v * c.today.booked) / total))
}
/** The current hour (10 AM) is highlighted on the chart. */
export const NOW_HOUR = 10

/** Patients seen on the same weekday last week (design KPI: +8% vs last Wed; 452 for the 33 clinics since v15.2). */
export const PATIENTS_LAST_WEEK = 452

/** Module KPIs, computed from the clinics where the design figures allow it. */
export function clinicKpis(list: Clinic[] = CLINICS) {
  const running = list.filter((c) => c.status !== "paused")
  const seen = list.reduce((s, c) => s + c.today.seen, 0)
  // Home care has no waiting room (its "avgWait" counts visits left), so waits come from the clinics.
  const waits = running.filter((c) => c.kind !== "homecare")
  const longest = [...waits].sort((a, b) => b.today.avgWait - a.today.avgWait)[0]
  const keys = new Set(list.map((c) => c.key))
  const roster = DOCTORS.filter((d) => d.active && keys.has(d.clinic))
  return {
    clinics: list.length,
    open: running.length,
    // v15.2: from the shared staff roster (Figma: 41 on duty of 52) — staff away today (off or on leave) aren't on duty.
    doctors: roster.length,
    onDuty: roster.filter((d) => d.status !== "off" && d.status !== "leave").length,
    seen,
    seenDelta: Math.round(((seen - PATIENTS_LAST_WEEK) / PATIENTS_LAST_WEEK) * 100),
    // v15.2: weighted by the patients waiting now, so a busy clinic counts more than an empty one (Figma: 12 min).
    avgWait: Math.round(
      waits.reduce((s, c) => s + c.today.avgWait * c.today.waiting, 0) / Math.max(1, waits.reduce((s, c) => s + c.today.waiting, 0))
    ),
    longest,
  }
}

/** Average wait over 20 min shows in warning text (brief §5). */
export const LONG_WAIT = 20

/* ---------------------------------------------------------------- New clinic checklist */
export type ChecklistKey = "name" | "location" | "hours" | "services" | "doctor"
export const CHECKLIST: ChecklistKey[] = ["name", "location", "hours", "services", "doctor"]

/** "Before you open it": which of the 5 steps a clinic has done. */
export function checklistOf(c: Pick<Clinic, "name" | "specialty" | "branch" | "floor" | "wing" | "hours" | "services" | "doctors" | "live">): Record<ChecklistKey, boolean> {
  if (c.live) return c.live.checklist
  return {
    name: !!c.name.en.trim() && !!c.name.ar.trim() && !!c.specialty.en.trim(),
    location: !!c.branch.en && (c.floor > 0 || !!c.wing),
    hours: WEEKDAYS.some((d) => c.hours[d].length > 0),
    services: c.services.some((s) => s.active),
    doctor: c.doctors.length > 0,
  }
}

/** A new clinic stays hidden from booking until every checklist step is done. */
export const isSettingUp = (c: Clinic) => !!c.isNew && !Object.values(checklistOf(c)).every(Boolean)

/** A new clinic with a step left besides its services: a service just added does that one, and the clinic still takes no bookings. */
export const hasOtherStepLeft = (isNew: boolean | undefined, checklist: Record<ChecklistKey, boolean> | null) => !!isNew && !!checklist && CHECKLIST.some((k) => k !== "services" && !checklist[k])

const EMPTY_WEEK: Record<Weekday, string[]> = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] }

/** A clinic made with New clinic: no hours, services or rooms yet (the checklist asks for them), today and month at 0. */
export function blankClinic(key: string, fields: Partial<Clinic>): Clinic {
  return {
    key,
    name: bi("", ""),
    short: bi("", ""),
    specialty: bi("", ""),
    specialtyCode: null,
    icon: "hospital",
    tone: "accent",
    head: bi("", ""),
    headInitials: "",
    floor: 0,
    wing: "",
    ext: "",
    whatsapp: "",
    branch: RIYADH,
    ages: null,
    status: "open",
    closesAt: "22:00",
    doctorCount: 0,
    roomCount: 0,
    today: { seen: 0, booked: 0, waiting: 0, avgWait: 0 },
    month: { visits: 0, utilisation: 0, noShow: 0, rating: "—", reviews: 0, revenue: 0, insuredPct: 0, visitsDelta: 0, noShowDelta: 0 },
    doctors: [],
    rooms: [],
    hours: EMPTY_WEEK,
    rules: STD_RULES,
    closures: [],
    services: [],
    specialtyTools: { eyes: false, dental: false },
    visitTypes: ["inPerson", "telehealth"],
    hasRooms: true,
    kind: "clinic",
    isNew: true,
    ...fields,
  }
}

/** Third stat box on the clinic card: Doctors, Therapists, Dietitians or Practitioners (from the Nabdi specialty). */
export const staffLabel = (c: Pick<Clinic, "specialtyCode">) => staffLabelOf(c.specialtyCode)

/** Doctor specialties (Doctors · profile): the Nabdi list plus the specialties of clinics that aren't on Nabdi (Orthopedics). */
export const SPECIALTIES: Bi[] = [
  ...NABDI_SPECIALTIES.map((s) => bi(s.nameEn, s.nameAr)),
  ...CLINICS.filter((c) => !c.specialtyCode).map((c) => c.specialty),
]

/** Shared doctors list (heads and clinic doctors) for "Head of clinic". */
export const ALL_DOCTORS = (list: Clinic[]) => {
  const seen = new Map<string, { name: Bi; initials: string }>()
  for (const c of list) for (const d of c.doctors) if (!seen.has(d.name.en)) seen.set(d.name.en, { name: d.name, initials: d.initials })
  return [...seen.values()]
}

/**
 * v15.2 · a clinic's name by key, for other modules' mock data (Billing lines, records, messages…): the Clinics seed is
 * the only clinic list (v13.2), so renaming a clinic renames it everywhere.
 */
export const clinicName = (key: string): Bi => clinicByKey(key)?.name ?? bi(key, key)
