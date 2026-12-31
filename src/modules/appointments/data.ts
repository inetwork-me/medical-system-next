import type { Bi } from "@/lib/mock/bi"
import { clinicByKey } from "@/modules/clinics/data"
import { APPT_DOCTOR_KEY, DOCTORS as ROSTER, doctorByKey, type Doctor as RosterDoctor } from "@/modules/doctors/data"

/**
 * Appointments mock data (FigCraft · Appointments). "Today" is Mon 16 Nov 2026 and "now" is 10:40, like the design.
 * Today's board is the design's data; every other day is generated deterministically from the doctors' templates,
 * so the calendar, week view and agenda stay stable between reloads.
 */

export const TODAY = "2026-11-16"
export const NOW_MIN = 10 * 60 + 40
export const NOW_LABEL = "10:40"
/** Board hours: 08:00–16:00 (8 rows). */
export const DAY_START = 8 * 60
export const DAY_END = 16 * 60

/**
 * v13.2: a bookable staff id. The 4 board doctors keep their short ids (km, az, so, hf); everyone else in the shared
 * roster (Doctors module) — every clinic's doctors, the home-care nurse "nh", the physiotherapists "pt"… — is booked
 * by their roster key.
 */
export type DoctorId = string
type BoardId = "km" | "az" | "so" | "hf"
export type Doctor = { id: DoctorId; initials: string; name: Bi; clinic: Bi; color: string; room: number }

/** The Appointments board's 4 doctors, from the shared roster (Doctors module). */
const BOARD_LOOK: { id: BoardId; color: string; room: number }[] = [
  { id: "km", color: "var(--chart-1)", room: 3 },
  { id: "az", color: "var(--chart-2)", room: 1 },
  { id: "so", color: "var(--chart-3)", room: 5 },
  { id: "hf", color: "var(--chart-4)", room: 2 },
]
export const DOCTORS: Doctor[] = BOARD_LOOK.map(({ id, color, room }) => {
  const d = doctorByKey(APPT_DOCTOR_KEY[id])!
  return { id, initials: d.initials, name: d.name, clinic: clinicByKey(d.clinic)!.name, color, room }
})
/** Roster key → booking id (the board doctors keep their short ids). */
const BOARD_ID = Object.fromEntries(Object.entries(APPT_DOCTOR_KEY).map(([id, key]) => [key, id])) as Record<string, BoardId>
export const apptIdOf = (rosterKey: string): DoctorId => BOARD_ID[rosterKey] ?? rosterKey
/** Booking id → roster key. */
export const rosterKeyOf = (id: DoctorId): string => APPT_DOCTOR_KEY[id as BoardId] ?? id
const LOOK_COLORS = ["var(--chart-5)", "var(--chart-2)", "var(--chart-3)", "var(--chart-1)", "var(--chart-4)"]
/** A roster member as an Appointments doctor (no board column, no room number). */
export function apptDoctorOf(d: RosterDoctor): Doctor {
  const board = DOCTORS.find((x) => x.id === apptIdOf(d.key))
  if (board) return board
  const n = [...d.key].reduce((a, ch) => a + ch.charCodeAt(0), 0)
  return { id: d.key, initials: d.initials, name: d.name, clinic: clinicByKey(d.clinic)?.name ?? d.title, color: LOOK_COLORS[n % LOOK_COLORS.length], room: 0 }
}
/**
 * Home care staff (v13.0 → v13.2): roster members flagged "does home visits" (role nurse / therapist), from the shared
 * roster (Doctors module). Their clinic stays their own: the nurse is Home care, the physiotherapist is Physiotherapy.
 */
export const HOME_STAFF: Doctor[] = ROSTER.filter((d) => d.doesHomeVisits).map(apptDoctorOf)
/** The board's 4 doctors (fixed columns); everyone else gets a column only on days they have bookings. */
export const isBoardDoctor = (id: DoctorId) => DOCTORS.some((d) => d.id === id)
/** v13.2: every bookable staff id (board doctors first, then the rest of the shared roster). */
export const ALL_STAFF_IDS: DoctorId[] = [...DOCTORS.map((d) => d.id), ...ROSTER.map((d) => apptIdOf(d.key)).filter((id) => !DOCTORS.some((d) => d.id === id))]
export const isHomeStaff = (id: DoctorId) => !!doctorByKey(rosterKeyOf(id))?.doesHomeVisits
export const doctorById = (id: DoctorId): Doctor => {
  const board = DOCTORS.find((d) => d.id === id)
  if (board) return board
  const d = doctorByKey(id)
  return d ? apptDoctorOf(d) : { id, initials: "—", name: { en: id, ar: id }, clinic: { en: "—", ar: "—" }, color: "var(--chart-5)", room: 0 }
}

export type ApptStatus = "booked" | "confirmed" | "arrived" | "withDoctor" | "completed" | "noShow" | "cancelled"
export const STATUSES: ApptStatus[] = ["booked", "confirmed", "arrived", "withDoctor", "completed", "noShow", "cancelled"]

export type Appointment = {
  id: string
  date: string
  doctor: DoctorId
  /** Minutes from midnight */
  start: number
  duration: number
  /** null = unnamed booked slot (week view: "Booked slot") */
  patient: Bi | null
  reason: Bi | null
  status: ApptStatus
  telehealth?: boolean
  /** Minutes from midnight the patient arrived (arrived) or was called in (with doctor) — waiting room timers. */
  since?: number
  /** v13.0: a home visit (the nurse or therapist goes to the patient). */
  home?: HomeVisit
  /** How it was booked when it's known (v13.6 seeds the Nabdi ones); otherwise the overlays derive it. */
  bookedVia?: BookedVia
}

/** Booking channel: phone, online (app, website, WhatsApp), the desk, or Nabdi (outside booking system, v13.6). */
export type BookedVia = "phone" | "online" | "desk" | "nabdi"

/** Home visit tracking: booked → on the way → arrived → completed (or the patient wasn't home). */
export type HomeStatus = "booked" | "onTheWay" | "arrived" | "completed" | "notHome"
export type HomeVisit = {
  addressId: string
  /** Distance from the branch and the fee band it falls in. */
  km: number
  fee: number
  phone: string
  /** How to get in (gate code, floor). */
  access: Bi
  kind: "vaccine" | "physio"
  /** Service key (home services). */
  service: string
  bookedBy: Bi
  bookedOn: string
  bookedVia: BookedVia
  status: HomeStatus
  /** Minutes from midnight. */
  onTheWayAt?: number
  arrivedAt?: number
  completedAt?: number
}

/** Lunch breaks drawn on the boards (not appointments). */
export type Break = { doctor: DoctorId; start: number; duration: number }

const t = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`

type Row = [DoctorId, string, number, string, string, string, string, ApptStatus, boolean?]
// doctor, start, minutes, patient EN, patient AR, reason EN, reason AR, status, telehealth
const TODAY_ROWS: Row[] = [
  ["az", "08:00", 20, "Lina Haddad", "لينا حداد", "Vaccination", "تطعيم", "completed"],
  ["km", "08:30", 30, "Sara Ahmed", "سارة أحمد", "Follow-up", "متابعة", "completed"],
  ["hf", "08:30", 30, "Ali Hassan", "علي حسن", "Knee pain", "ألم الركبة", "completed"],
  ["az", "08:40", 20, "Reem Al-Harbi", "ريم الحربي", "Follow-up", "متابعة", "completed"],
  ["so", "09:00", 60, "Noura Al-Rashid", "نورة الراشد", "Cleaning", "تنظيف", "completed"],
  ["km", "09:15", 45, "Omar Al-Harbi", "عمر الحربي", "Echo review", "مراجعة إيكو", "completed"],
  ["az", "09:20", 20, "Yazan Saleh", "يزن صالح", "Check-up", "كشف", "noShow"],
  ["hf", "09:30", 30, "Majed Al-Qahtani", "ماجد القحطاني", "Physio review", "مراجعة علاج طبيعي", "completed"],
  ["km", "10:00", 30, "Yousef Nasser", "يوسف ناصر", "ECG review", "مراجعة تخطيط", "withDoctor"],
  ["so", "10:15", 45, "Maha Saleh", "مها صالح", "Filling", "حشوة", "withDoctor"],
  ["az", "10:20", 20, "Jana Al-Qahtani", "جنى القحطاني", "Fever", "حرارة", "withDoctor"],
  ["km", "10:30", 30, "Abdullah Al-Qahtani", "عبدالله القحطاني", "Consultation", "استشارة", "arrived"],
  ["hf", "10:30", 30, "Saad Al-Dossary", "سعد الدوسري", "Back pain", "ألم الظهر", "arrived"],
  ["az", "10:40", 20, "Omar Faisal", "عمر فيصل", "Asthma", "ربو", "arrived"],
  ["az", "11:00", 20, "Layan Ali", "ليان علي", "Check-up", "كشف", "confirmed"],
  ["hf", "11:00", 30, "Abeer Mohammed", "عبير محمد", "Follow-up", "متابعة", "confirmed"],
  ["so", "11:15", 45, "Khalid Al-Zahrani", "خالد الزهراني", "Root canal", "علاج عصب", "confirmed"],
  ["km", "11:30", 30, "Nasser Al-Otaibi", "ناصر العتيبي", "New patient", "مريض جديد", "confirmed"],
  ["az", "11:40", 20, "Hamad Nasser", "حمد ناصر", "Follow-up", "متابعة", "confirmed"],
  ["hf", "12:00", 30, "Turki Al-Anazi", "تركي العنزي", "Shoulder pain", "ألم الكتف", "booked"],
  ["so", "12:30", 30, "Faris Al-Malki", "فارس المالكي", "Check-up", "كشف", "cancelled"],
  ["km", "13:00", 60, "Faisal Al-Shehri", "فيصل الشهري", "Stress test", "اختبار الجهد", "booked"],
  ["az", "13:30", 20, "Tala Ahmed", "تالا أحمد", "Vaccination", "تطعيم", "booked"],
  ["so", "14:00", 60, "Huda Al-Mutairi", "هدى المطيري", "Crown fitting", "تركيب تاج", "booked"],
  ["hf", "14:00", 30, "Rana Youssef", "رنا يوسف", "Follow-up", "متابعة", "booked"],
  ["km", "14:30", 30, "Mona Al-Ghamdi", "منى الغامدي", "Follow-up", "متابعة", "confirmed", true],
  ["az", "15:00", 20, "Sara Khalid", "سارة خالد", "Check-up", "كشف", "booked"],
  ["hf", "15:30", 30, "Waleed Saad", "وليد سعد", "Follow-up", "متابعة", "booked", true],
]

const BREAKS: Break[] = [
  { doctor: "nh", start: t("12:00"), duration: 90 },
  { doctor: "pt", start: t("12:00"), duration: 60 },
  { doctor: "km", start: t("12:00"), duration: 60 },
  { doctor: "az", start: t("12:30"), duration: 30 },
  { doctor: "hf", start: t("13:00"), duration: 60 },
]
/** Dr. Sami Odeh has no lunch block on the design (his 12:30 slot is a cancelled visit). */
export const breaksFor = (doctor: DoctorId) => BREAKS.filter((b) => b.doctor === doctor)

/** Design · Waiting room: waiting 18 / 6 / 11 min, with the doctor 26 / 14 / 21 min at 10:40. */
const SINCE: Record<string, string> = {
  "Abdullah Al-Qahtani": "10:22",
  "Omar Faisal": "10:34",
  "Saad Al-Dossary": "10:29",
  "Yousef Nasser": "10:14",
  "Jana Al-Qahtani": "10:26",
  "Maha Saleh": "10:19",
}

const fromRow = (date: string, [doctor, start, duration, en, ar, ren, rar, status, tele]: Row, i: number): Appointment => ({
  id: `${date}-${doctor}-${start}-${i}`,
  date,
  doctor,
  start: t(start),
  duration,
  patient: { en, ar },
  reason: { en: ren, ar: rar },
  status,
  telehealth: tele,
  since: SINCE[en] ? t(SINCE[en]) : undefined,
  ...(NABDI_BOOKED.includes(en) ? { bookedVia: "nabdi" as const } : {}),
})
/** v13.6 sample: today's visits booked through Nabdi (both with Dr. Ahmed Zaki, Pediatrics). */
const NABDI_BOOKED = ["Layan Ali", "Tala Ahmed"]

/* ---------------------------------------------------------------- Dr. Khaled Mansour's week (design · Week view) */

type WeekRow = [string, string, number, string | null, ApptStatus]
const KM_WEEK: WeekRow[] = [
  ["2026-11-15", "08:30", 30, "Sara Ahmed", "completed"],
  ["2026-11-15", "09:30", 60, null, "completed"],
  ["2026-11-15", "11:00", 30, null, "completed"],
  ["2026-11-15", "13:00", 60, "Faisal Al-Shehri", "completed"],
  ["2026-11-17", "09:00", 30, null, "confirmed"],
  ["2026-11-17", "10:00", 30, "Yousef Nasser", "confirmed"],
  ["2026-11-17", "11:30", 60, "Nasser Al-Otaibi", "booked"],
  ["2026-11-17", "14:00", 30, null, "booked"],
  ["2026-11-18", "08:30", 30, "Sara Ahmed", "booked"],
  ["2026-11-18", "10:30", 30, "Abdullah Al-Qahtani", "confirmed"],
  ["2026-11-18", "13:00", 30, "Faisal Al-Shehri", "booked"],
  ["2026-11-18", "15:00", 30, null, "booked"],
  ["2026-11-19", "09:00", 60, null, "booked"],
  ["2026-11-19", "11:00", 30, null, "booked"],
]

/* ---------------------------------------------------------------- generator for every other day */

const POOL: Bi[] = TODAY_ROWS.map((r) => ({ en: r[3], ar: r[4] }))
const byEn = new Map(POOL.map((p) => [p.en, p]))
const REASONS: Record<DoctorId, Bi[]> = {
  km: [
    { en: "Follow-up", ar: "متابعة" },
    { en: "ECG review", ar: "مراجعة تخطيط" },
    { en: "Consultation", ar: "استشارة" },
    { en: "Echo review", ar: "مراجعة إيكو" },
  ],
  az: [
    { en: "Check-up", ar: "كشف" },
    { en: "Vaccination", ar: "تطعيم" },
    { en: "Follow-up", ar: "متابعة" },
    { en: "Fever", ar: "حرارة" },
  ],
  so: [
    { en: "Cleaning", ar: "تنظيف" },
    { en: "Filling", ar: "حشوة" },
    { en: "Root canal", ar: "علاج عصب" },
    { en: "Check-up", ar: "كشف" },
  ],
  hf: [
    { en: "Follow-up", ar: "متابعة" },
    { en: "Knee pain", ar: "ألم الركبة" },
    { en: "Back pain", ar: "ألم الظهر" },
    { en: "Physio review", ar: "مراجعة علاج طبيعي" },
  ],
  nh: [],
  pt: [],
}
/** Slot templates per doctor (start, minutes). */
const TEMPLATES: Record<DoctorId, [string, number][]> = {
  km: [["08:30", 30], ["09:15", 45], ["10:00", 30], ["10:30", 30], ["11:30", 30], ["13:00", 60], ["14:30", 30], ["15:00", 30]],
  az: [["08:00", 20], ["08:40", 20], ["09:20", 20], ["10:00", 20], ["10:40", 20], ["11:20", 20], ["13:30", 20], ["14:20", 20], ["15:00", 20]],
  so: [["09:00", 60], ["10:15", 45], ["11:15", 45], ["14:00", 60], ["15:00", 45]],
  hf: [["08:30", 30], ["09:30", 30], ["10:30", 30], ["11:00", 30], ["12:00", 30], ["14:00", 30], ["15:30", 30]],
  nh: [],
  pt: [],
}

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Clinic days: Sunday–Thursday and Saturday; Friday is closed. */
export const isClosed = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay() === 5

function generate(date: string, doctor: DoctorId): Appointment[] {
  if (isClosed(date)) return []
  const sat = new Date(`${date}T12:00:00Z`).getUTCDay() === 6
  const slots = TEMPLATES[doctor].filter((_, i) => !sat || i < 3)
  const out: Appointment[] = []
  slots.forEach(([start, duration], i) => {
    const h = hash(`${date}|${doctor}|${i}`)
    if (h % 10 < 3) return // ~30% of slots stay free
    const past = date < TODAY
    const status: ApptStatus = past ? (h % 17 === 0 ? "noShow" : h % 13 === 0 ? "cancelled" : "completed") : h % 3 === 0 ? "confirmed" : "booked"
    out.push({
      id: `${date}-${doctor}-${start}`,
      date,
      doctor,
      start: t(start),
      duration,
      patient: POOL[(h >>> 4) % POOL.length],
      reason: REASONS[doctor][(h >>> 8) % REASONS[doctor].length],
      status,
    })
  })
  return out
}

const cache = new Map<string, Appointment[]>()

/** All appointments on a day (every doctor), sorted by time. */
export function appointmentsOn(date: string): Appointment[] {
  const hit = cache.get(date)
  if (hit) return hit
  let list: Appointment[]
  if (date === TODAY) list = TODAY_ROWS.map((r, i) => fromRow(date, r, i))
  else {
    list = DOCTORS.flatMap((d) => generate(date, d.id))
    const week = KM_WEEK.filter((w) => w[0] === date)
    if (week.length) {
      list = list.filter((a) => a.doctor !== "km")
      list.push(
        ...week.map(([, start, duration, name, status], i) => ({
          id: `${date}-km-${start}-${i}`,
          date,
          doctor: "km" as const,
          start: t(start),
          duration,
          patient: name ? byEn.get(name) ?? null : null,
          reason: name ? REASONS.km[i % REASONS.km.length] : null,
          status,
        }))
      )
    }
  }
  list.push(...HOME_VISITS.filter((h) => h.date === date))
  // Design · New appointment · Conflict: Dr. Ahmed Zaki already has Layan Ali at 11:00 on 18 Nov.
  if (date === "2026-11-18") {
    list = list.filter((a) => !(a.doctor === "az" && a.start < t("11:20") && a.start + a.duration > t("11:00")))
    list.push({ id: "2026-11-18-az-layan", date, doctor: "az", start: t("11:00"), duration: 20, patient: { en: "Layan Ali", ar: "ليان علي" }, reason: { en: "Check-up", ar: "كشف" }, status: "confirmed" })
  }
  list.sort((a, b) => a.start - b.start || DOCTORS.findIndex((d) => d.id === a.doctor) - DOCTORS.findIndex((d) => d.id === b.doctor))
  cache.set(date, list)
  return list
}

/** Busy days in November 2026 (design · Month view). Other months fall back to the generated count. */
const NOV_COUNTS: Record<number, number> = {
  1: 31, 2: 42, 3: 39, 4: 44, 5: 28, 7: 12, 8: 33, 9: 45, 10: 41, 11: 38, 12: 30, 14: 14, 15: 40, 16: 48, 17: 36, 18: 33, 19: 21,
  21: 8, 22: 25, 23: 19, 24: 14, 25: 11, 26: 6, 28: 2, 29: 4, 30: 3,
}
export const ALMOST_FULL = 44

/** Booked appointments for the month grid (clinic-wide, every branch). */
export function dayCount(date: string) {
  if (isClosed(date)) return 0
  if (date.startsWith("2026-11-")) return NOV_COUNTS[Number(date.slice(8, 10))] ?? 0
  return appointmentsOn(date).filter((a) => a.status !== "cancelled").length * 2
}

/* ---------------------------------------------------------------- date helpers (ISO yyyy-mm-dd, UTC noon) */

export const toDate = (iso: string) => new Date(`${iso}T12:00:00Z`)
export const iso = (d: Date) => d.toISOString().slice(0, 10)
/** The day of a date picked in a date picker (local midnight): its local parts. `iso` would give the day before in Riyadh (UTC+3). */
export const isoOfPicked = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export function addDays(date: string, n: number) {
  const d = toDate(date)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}
export function addMonths(date: string, n: number) {
  const d = toDate(`${date.slice(0, 7)}-01`)
  d.setUTCMonth(d.getUTCMonth() + n)
  return iso(d)
}
/** Sunday that starts the week of `date`. */
export const weekStart = (date: string) => addDays(date, -toDate(date).getUTCDay())
/** Month grid (Sunday-first) covering the month of `date`. */
export function monthCells(date: string) {
  const first = `${date.slice(0, 7)}-01`
  const start = weekStart(first)
  const days = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate()
  const weeks = Math.ceil((toDate(first).getUTCDay() + days) / 7)
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))
}

/* ---------------------------------------------------------------- doctor schedules (design · Doctor schedules) */

/** Working hours Sunday → Saturday: "08–16", "off" (day off this week) or null (not a working day). */
export type DayHours = string | "off" | null
export type Schedule = { slot: number; week: DayHours[]; load: [number, number] }
export const SCHEDULES: Record<DoctorId, Schedule> = {
  km: { slot: 30, week: ["08–16", "08–16", "08–16", "08–14", "08–16", null, "09–13"], load: [14, 16] },
  az: { slot: 20, week: ["08–16", "08–16", "off", "08–16", "08–16", null, null], load: [18, 20] },
  so: { slot: 45, week: ["09–17", "09–17", "09–17", "09–17", "09–13", null, "09–13"], load: [8, 12] },
  hf: { slot: 30, week: ["08–16", "08–16", "08–16", "08–16", "08–16", null, null], load: [10, 14] },
  nh: { slot: 20, week: ["08–16", "08–16", "08–16", "08–16", "08–16", null, null], load: [6, 10] },
  pt: { slot: 45, week: ["08–16", "08–16", "08–16", "08–16", "08–16", null, null], load: [4, 6] },
}

/**
 * v13.2: any bookable staff member's schedule. Board doctors and the home staff use SCHEDULES; every other clinic's
 * doctor gets one from their roster hours (Clinic page › Schedule / Doctor › Hours): Sun → Sat, slot = clinic visit
 * length + gap.
 */
export function scheduleOf(id: DoctorId): Schedule {
  if (SCHEDULES[id]) return SCHEDULES[id]
  const d = doctorByKey(rosterKeyOf(id))
  const rules = d ? clinicByKey(d.clinic)?.rules : undefined
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const
  const week: DayHours[] = days.map((wd) => {
    const shifts = d?.week[wd] ?? []
    if (!shifts.length) return null
    const from = Math.min(...shifts.map((s) => Number(s.from.slice(0, 2))))
    const to = Math.max(...shifts.map((s) => Math.ceil(Number(s.to.slice(0, 2)) + Number(s.to.slice(3, 5)) / 60)))
    return `${String(from).padStart(2, "0")}–${String(to).padStart(2, "0")}`
  })
  return { slot: (d?.booking.visitMin ?? rules?.slotMin ?? 15) + (rules?.gapMin ?? 5), week, load: [d?.today.booked ?? 0, d?.booking.maxPerDay ?? 16] }
}

export type TimeOffReason = "annual" | "sick" | "training" | "personal" | "other"
export type TimeOff = { id: string; doctor: DoctorId; from: string; to: string; reason: TimeOffReason }
/** Dr. Huda Fares is on leave 22–24 Nov (design). */
export const TIME_OFF: TimeOff[] = [{ id: "to-hf-1", doctor: "hf", from: "2026-11-22", to: "2026-11-24", reason: "annual" }]

/** Booked patients for a doctor between two dates (inclusive) — "N patients are booked in these days". */
export function bookedBetween(doctor: DoctorId, from: string, to: string) {
  let n = 0
  for (let d = from; d <= to; d = addDays(d, 1)) n += appointmentsOn(d).filter((a) => a.doctor === doctor && a.status !== "cancelled" && a.patient).length
  return n
}

/* ---------------------------------------------------------------- booking (design · New appointment) */

export type Service = { key: string; name: Bi; minutes: number; fee: number }
/** Services per clinic (doctor), with length and fee in SAR. */
export const SERVICES: Record<DoctorId, Service[]> = {
  km: [
    { key: "consultation", name: { en: "Consultation", ar: "استشارة" }, minutes: 30, fee: 500 },
    { key: "follow-up", name: { en: "Follow-up", ar: "متابعة" }, minutes: 30, fee: 400 },
    { key: "ecg", name: { en: "ECG review", ar: "مراجعة تخطيط" }, minutes: 30, fee: 450 },
    { key: "stress", name: { en: "Stress test", ar: "اختبار الجهد" }, minutes: 60, fee: 900 },
  ],
  az: [
    { key: "follow-up", name: { en: "Follow-up", ar: "متابعة" }, minutes: 20, fee: 350 },
    { key: "check-up", name: { en: "Check-up", ar: "كشف" }, minutes: 20, fee: 300 },
    { key: "vaccination", name: { en: "Vaccination", ar: "تطعيم" }, minutes: 20, fee: 150 },
  ],
  so: [
    { key: "check-up", name: { en: "Check-up", ar: "كشف" }, minutes: 45, fee: 200 },
    { key: "cleaning", name: { en: "Cleaning", ar: "تنظيف" }, minutes: 45, fee: 300 },
    { key: "filling", name: { en: "Filling", ar: "حشوة" }, minutes: 45, fee: 450 },
    { key: "root-canal", name: { en: "Root canal", ar: "علاج عصب" }, minutes: 90, fee: 1200 },
  ],
  hf: [
    { key: "follow-up", name: { en: "Follow-up", ar: "متابعة" }, minutes: 30, fee: 400 },
    { key: "consultation", name: { en: "Consultation", ar: "استشارة" }, minutes: 30, fee: 500 },
    { key: "physio", name: { en: "Physio review", ar: "مراجعة علاج طبيعي" }, minutes: 30, fee: 350 },
  ],
  // Home services (flagged "can be done at home"), v13.0.
  nh: [
    { key: "flu-adult", name: { en: "Flu vaccine · adult", ar: "لقاح الإنفلونزا · بالغ" }, minutes: 15, fee: 90 },
    { key: "flu-child", name: { en: "Flu vaccine · child", ar: "لقاح الإنفلونزا · طفل" }, minutes: 15, fee: 70 },
  ],
  pt: [{ key: "physio", name: { en: "Physiotherapy session", ar: "جلسة علاج طبيعي" }, minutes: 45, fee: 300 }],
}

/**
 * v13.2: services a staff member can book. Board doctors and the home staff keep their own lists; every other clinic's
 * doctor books their clinic's services (Clinic page › Services & prices, cash price).
 */
export function servicesFor(id: DoctorId, clinic?: { services: { id: string; name: Bi; minutes: number; active: boolean; prices: { cash: number } }[] }): Service[] {
  // Home staff keep their home-service list for home visits; booked in clinic (a clinic passed) they book its services.
  if (SERVICES[id] && (!clinic || DOCTORS.some((d) => d.id === id))) return SERVICES[id]
  const d = doctorByKey(rosterKeyOf(id))
  const c = clinic ?? (d ? clinicByKey(d.clinic) : undefined)
  return (c?.services ?? []).filter((s) => s.active).map((s) => ({ key: s.id, name: s.name, minutes: s.minutes, fee: s.prices.cash }))
}

export type Slot = { start: number; held: boolean; past: boolean }

/**
 * Bookable start times for a doctor on a day: every slot inside working hours, minus lunch. A few are "held" (kept
 * for walk-ins, greyed like the design); past times today are greyed too. Booked times stay pickable — picking one
 * shows the conflict, so reception can double-book urgent cases.
 */
/** Design · New appointment: Dr. Ahmed Zaki on 18 Nov has 08:20, 09:00, 11:20 and 14:10 greyed. */
const HELD_AZ_18 = ["08:20", "09:00", "11:20", "14:10"].map(t)

/**
 * Limits from the doctor's clinic (Clinics · Schedule: hours, closures, booking rules), passed in by the screens so
 * this module doesn't depend on Clinics: closed → no slots; otherwise slots stay inside from–to, every `step` min.
 */
export type ClinicLimits =
  | { closed: true }
  | {
      closed: false
      from: number
      to: number
      step: number
      /** From the Doctors module: the doctor's own shifts replace this module's SCHEDULES for the day. */
      own?: boolean
      /** Slots only inside these shifts (minutes). */
      ranges?: [number, number][]
      /** Most slots offered in a day (the doctor's "Max per day"). */
      max?: number
    }

export function slotsFor(doctor: DoctorId, date: string, clinic?: ClinicLimits | null): Slot[] {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay()
  if (clinic?.closed) return []
  const own = clinic && clinic.own
  const sched = scheduleOf(doctor)
  const hours = own ? `${clinic.from / 60}–${clinic.to / 60}` : sched.week[day]
  if (!hours || hours === "off") return []
  let [open, close] = own ? [clinic.from, clinic.to] : hours.split("–").map((h) => Number(h) * 60)
  if (clinic && !own) {
    open = Math.max(open, clinic.from)
    close = Math.min(close, clinic.to)
  }
  const step = clinic?.step ?? sched.slot
  const lunch = breaksFor(doctor)
  const out: Slot[] = []
  for (let m = open; m + step <= close; m += step) {
    if (lunch.some((b) => m < b.start + b.duration && m + step > b.start)) continue
    if (clinic?.ranges && !clinic.ranges.some(([a, z]) => m >= a && m + step <= z)) continue
    if (clinic?.max && out.length >= clinic.max) break
    const held = date === "2026-11-18" && doctor === "az" ? HELD_AZ_18.includes(m) : hash(`${date}|${doctor}|held|${m}`) % 6 === 0
    out.push({ start: m, held, past: date < TODAY || (date === TODAY && m <= NOW_MIN) })
  }
  return out
}

/* ---------------------------------------------------------------- home visits (v13.0) */

/** Home-service keys that are vaccines (Complete home visit asks for a batch). */
export const VACCINE_SERVICES = ["flu-adult", "flu-child"]

const home = (id: string, date: string, doctor: DoctorId, start: string, minutes: number, patient: Bi, reason: Bi, status: ApptStatus, h: Omit<HomeVisit, "kind">): Appointment => ({
  id,
  date,
  doctor,
  start: t(start),
  duration: minutes,
  patient,
  reason,
  status,
  home: { kind: VACCINE_SERVICES.includes(h.service) ? "vaccine" : "physio", ...h },
})

/**
 * The design's home visit (Fahad Al-Dosari, Wed 18 Nov 10:20, nurse on the way since 10:02) plus two more that day, so
 * the calendar, list and the nurse's day have home visits to show (today's design counts stay as drawn).
 */
export const HOME_VISITS: Appointment[] = [
  home("hv-2026-11-18-fahad", "2026-11-18", "nh", "10:20", 15, { en: "Fahad Al-Dosari", ar: "فهد الدوسري" }, { en: "Flu vaccine · adult", ar: "لقاح الإنفلونزا · بالغ" }, "confirmed", {
    addressId: "adr-004891-home",
    km: 12,
    fee: 150,
    phone: "059 300 1287",
    access: { en: "Gate code 2580 · 2nd floor", ar: "رمز البوابة 2580 · الدور الثاني" },
    service: "flu-adult",
    bookedBy: { en: "Reem", ar: "ريم" },
    bookedOn: "2026-11-16",
    bookedVia: "phone",
    status: "onTheWay",
    onTheWayAt: t("10:02"),
  }),
  home("hv-2026-11-18-sara", "2026-11-18", "nh", "08:40", 15, { en: "Sara Ahmed", ar: "سارة أحمد" }, { en: "Flu vaccine · adult", ar: "لقاح الإنفلونزا · بالغ" }, "confirmed", {
    addressId: "adr-004812-home",
    km: 8,
    fee: 150,
    phone: "050 123 4567",
    access: { en: "Villa 22 · ring the bell", ar: "فيلا 22 · دق الجرس" },
    service: "flu-adult",
    bookedBy: { en: "Huda", ar: "هدى" },
    bookedOn: "2026-11-12",
    bookedVia: "online",
    status: "booked",
  }),
  home("hv-2026-11-18-yousef", "2026-11-18", "pt", "13:30", 45, { en: "Yousef Nasser", ar: "يوسف ناصر" }, { en: "Physiotherapy session", ar: "جلسة علاج طبيعي" }, "booked", {
    addressId: "adr-004861-home",
    km: 17,
    fee: 250,
    phone: "054 222 8890",
    access: { en: "Ground floor · ramp at the side door", ar: "الدور الأرضي · فيه منحدر عند الباب الجانبي" },
    service: "physio",
    bookedBy: { en: "Sami", ar: "سامي" },
    bookedOn: "2026-11-10",
    bookedVia: "phone",
    status: "booked",
  }),
]
