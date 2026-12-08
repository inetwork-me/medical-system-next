/**
 * Home care demo data (v16.0 · Figma file 6, page Home care). Pure TS (rules tests import it).
 *
 * The demo clock is today 10:52 (the time on every Home care frame). Five full-service ambulances at the Olaya base;
 * today's visits and requests (12 requested today: 5 from the Nabdi app, 4 from Appointments › Home visits, 3 from the
 * call centre) and past visits for History. Positions are on the static street map: `at(x, y)` turns a point of the
 * 716 × 520 Figma map into latitude / longitude (12 m per point, around Riyadh's north), so the GPS feed, distances and
 * ETAs work in real units and the map puts the pins back where the design has them.
 */
import type { LatLng } from "@/lib/integrations/gps"
import { DEMO_TODAY } from "@/lib/mock/clock"
import { hm } from "./rules"
import type { Ambulance, Bi, HcPatient, Visit } from "./types"

/* ------------------------------------------------------------------ map projection */

export const MAP = { w: 716, h: 520, lat0: 24.8, lng0: 46.62, dLat: 1.0792e-4, dLng: 1.187e-4 } as const
/** A point of the Figma map (x, y) → latitude / longitude. */
export const at = (x: number, y: number): LatLng => ({ lat: +(MAP.lat0 - y * MAP.dLat).toFixed(6), lng: +(MAP.lng0 + x * MAP.dLng).toFixed(6) })
/** Latitude / longitude → a point of the Figma map. */
export const toPx = (p: LatLng) => ({ x: (p.lng - MAP.lng0) / MAP.dLng, y: (MAP.lat0 - p.lat) / MAP.dLat })

/** Straight polyline through `pts`, cut into `n` evenly spaced steps (the mock feed moves one step per tick). */
export function line(pts: [number, number][], n: number): LatLng[] {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  const total = seg.reduce((a, b) => a + b, 0)
  const out: LatLng[] = []
  for (let k = 0; k <= n; k++) {
    let d = (total * k) / n
    let i = 0
    while (i < seg.length - 1 && d > seg[i]) d -= seg[i++]
    const f = seg[i] ? Math.min(1, d / seg[i]) : 0
    out.push(at(pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f))
  }
  return out
}

/* ------------------------------------------------------------------ the day */

export const HC_TODAY = DEMO_TODAY
/** Demo time: 10:52 (every frame's status bar and "now"). */
export const HC_NOW = hm("10:52")
/** The Olaya base, where every unit parks. */
export const OLAYA_BASE = at(394, 260)
export const BASES: { id: string; name: Bi }[] = [{ id: "olaya", name: { en: "Olaya base", ar: "قاعدة العليا" } }]

const daysAgo = (n: number) => {
  const d = new Date(`${HC_TODAY}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/* ------------------------------------------------------------------ areas */

export const AREAS = {
  malqa: { en: "Al Malqa", ar: "الملقا" },
  hittin: { en: "Hittin", ar: "حطين" },
  yasmin: { en: "Al Yasmin", ar: "الياسمين" },
  olaya: { en: "Olaya", ar: "العليا" },
  nakheel: { en: "Al Nakheel", ar: "النخيل" },
  rawdah: { en: "Al Rawdah", ar: "الروضة" },
  malaz: { en: "Al Malaz", ar: "الملز" },
} satisfies Record<string, Bi>

/** Area labels on the street map (Figma positions). */
export const MAP_LABELS: { area: keyof typeof AREAS; x: number; y: number }[] = [
  { area: "malqa", x: 215, y: 10 },
  { area: "hittin", x: 29, y: 125 },
  { area: "yasmin", x: 473, y: 42 },
  { area: "olaya", x: 337, y: 312 },
  { area: "nakheel", x: 215, y: 354 },
  { area: "rawdah", x: 530, y: 270 },
  { area: "malaz", x: 501, y: 458 },
]

/* ------------------------------------------------------------------ patients */

const FEMALE = new Set(["p-sara", "p-noura", "p-maha", "p-reem", "p-hessa", "p-hind", "p-lama", "p-aisha", "p-ghada"])
const P = (p: Omit<HcPatient, "short" | "sex"> & { short?: Bi }): HcPatient => ({
  sex: FEMALE.has(p.id) ? "f" : "m",
  short: p.short ?? { en: `${p.name.en.split(" ")[0]} ${p.name.en.split(" ")[1]?.[0] ?? ""}.`, ar: `${p.name.ar.split(" ")[0]} ${p.name.ar.split(" ")[1]?.replace(/^ال/, "")[0] ?? ""}.` },
  ...p,
})

export const HC_PATIENTS: HcPatient[] = [
  P({ id: "p-sara", mrn: "204-031", name: { en: "Sara Alqahtani", ar: "سارة القحطاني" }, ageYears: 34, birthDate: "1992-04-12", phone: "+966 50 774 2210", email: "sara.alqahtani@example.com", area: AREAS.yasmin, address: { en: "Al Yasmin · 8 Al Murjan St · villa 2", ar: "الياسمين · شارع المرجان 8 · فيلا 2" }, loc: at(444, 83) }),
  P({ id: "p-noura", mrn: "198-552", name: { en: "Noura Alsubaie", ar: "نورة السبيعي" }, ageYears: 52, birthDate: "1974-02-03", phone: "+966 55 310 8824", area: AREAS.malqa, address: { en: "Al Malqa · 21 Al Thumamah Rd · villa 7", ar: "الملقا · طريق الثمامة 21 · فيلا 7" }, loc: at(235, 37) }),
  P({ id: "p-khalid", mrn: "187-209", name: { en: "Khalid Alfaraj", ar: "خالد الفرج" }, ageYears: 67, birthDate: "1959-08-19", phone: "+966 50 441 2096", area: AREAS.nakheel, address: { en: "Al Nakheel · 5 Al Wadi St · villa 11", ar: "النخيل · شارع الوادي 5 · فيلا 11" }, loc: at(232, 300) }),
  P({ id: "p-maha", mrn: "201-774", name: { en: "Maha Alrashid", ar: "مها الراشد" }, ageYears: 59, birthDate: "1967-05-27", phone: "+966 54 902 1187", area: AREAS.rawdah, address: { en: "Al Rawdah · 40 Khalid bin Al Walid St", ar: "الروضة · شارع خالد بن الوليد 40" }, loc: at(548, 205) }),
  P({
    id: "p-reem",
    mrn: "212-418",
    name: { en: "Reem Alshammari", ar: "ريم الشمري" },
    ageYears: 8,
    birthDate: "2018-09-02",
    guardian: { name: { en: "Fahad", ar: "فهد" }, relation: { en: "father", ar: "الأب" }, phone: "+966 55 218 4410" },
    area: AREAS.yasmin,
    address: { en: "Al Yasmin · 14 Al Sahaba St · villa 9", ar: "الياسمين · شارع الصحابة 14 · فيلا 9" },
    loc: at(470, 60),
  }),
  P({ id: "p-hessa", mrn: "204-118", name: { en: "Hessa Alqahtani", ar: "حصة القحطاني" }, ageYears: 64, birthDate: "1962-01-15", phone: "+966 53 118 6620", note: { en: "diabetic", ar: "سكري" }, area: AREAS.rawdah, address: { en: "Al Rawdah · 12 Ibn Kathir St · villa 4", ar: "الروضة · شارع ابن كثير 12 · فيلا 4" }, loc: at(520, 250) }),
  P({ id: "p-yousef", mrn: "209-660", name: { en: "Yousef Albaqami", ar: "يوسف البقمي" }, ageYears: 45, birthDate: "1981-11-30", phone: "+966 56 220 7731", area: AREAS.malaz, address: { en: "Al Malaz · 3 Al Ahsa St · flat 6", ar: "الملز · شارع الأحساء 3 · شقة 6" }, loc: at(545, 450) }),
  P({ id: "p-abdullah", mrn: "176-034", name: { en: "Abdullah Alotaibi", ar: "عبدالله العتيبي" }, short: { en: "Abdullah O.", ar: "عبدالله ع." }, ageYears: 71, birthDate: "1955-03-08", phone: "+966 50 901 4452", area: AREAS.hittin, address: { en: "Hittin · 17 Al Nada St · villa 3", ar: "حطين · شارع الندى 17 · فيلا 3" }, loc: at(100, 104) }),
  P({ id: "p-fahad", mrn: "190-245", name: { en: "Fahad Alharbi", ar: "فهد الحربي" }, ageYears: 58, birthDate: "1968-07-21", phone: "+966 55 870 3319", area: AREAS.malqa, address: { en: "Al Malqa · 9 Anas bin Malik Rd", ar: "الملقا · طريق أنس بن مالك 9" }, loc: at(258, 57) }),
  P({ id: "p-saad", mrn: "195-812", name: { en: "Saad Alshehri", ar: "سعد الشهري" }, ageYears: 49, birthDate: "1977-12-04", phone: "+966 59 640 2218", area: AREAS.hittin, address: { en: "Hittin · 30 Al Bayan St", ar: "حطين · شارع البيان 30" }, loc: at(55, 160) }),
  P({ id: "p-mansour", mrn: "183-467", name: { en: "Mansour Alghamdi", ar: "منصور الغامدي" }, ageYears: 62, birthDate: "1964-06-11", phone: "+966 50 338 9015", area: AREAS.olaya, address: { en: "Olaya · 66 Al Urubah Rd · flat 12", ar: "العليا · طريق العروبة 66 · شقة 12" }, loc: at(340, 300) }),
  P({ id: "p-hind", mrn: "207-390", name: { en: "Hind Alzahrani", ar: "هند الزهراني" }, ageYears: 38, birthDate: "1988-10-25", phone: "+966 54 776 1290", area: AREAS.malaz, address: { en: "Al Malaz · 11 Salahuddin St", ar: "الملز · شارع صلاح الدين 11" }, loc: at(505, 470) }),
  P({ id: "p-nasser", mrn: "171-128", name: { en: "Nasser Aldosari", ar: "ناصر الدوسري" }, ageYears: 74, birthDate: "1952-04-30", phone: "+966 55 604 1173", area: AREAS.olaya, address: { en: "Olaya · 4 Al Takhassusi St", ar: "العليا · شارع التخصصي 4" }, loc: at(360, 330) }),
  P({ id: "p-lama", mrn: "213-905", name: { en: "Lama Alharthi", ar: "لمى الحارثي" }, ageYears: 29, birthDate: "1997-02-17", phone: "+966 53 992 0486", area: AREAS.nakheel, address: { en: "Al Nakheel · 2 Al Imam Saud Rd", ar: "النخيل · طريق الإمام سعود 2" }, loc: at(250, 390) }),
  P({ id: "p-ibrahim", mrn: "168-733", name: { en: "Ibrahim Almutairi", ar: "إبراهيم المطيري" }, ageYears: 66, birthDate: "1960-09-09", phone: "+966 50 127 6648", area: AREAS.hittin, address: { en: "Hittin · 8 Al Rayyan St", ar: "حطين · شارع الريان 8" }, loc: at(80, 200) }),
  P({ id: "p-aisha", mrn: "159-021", name: { en: "Aisha Alshammari", ar: "عائشة الشمري" }, ageYears: 81, birthDate: "1945-01-22", phone: "+966 55 440 9306", area: AREAS.malqa, address: { en: "Al Malqa · 2 Al Malqa St", ar: "الملقا · شارع الملقا 2" }, loc: at(300, 20) }),
  P({ id: "p-abdulrahman", mrn: "192-640", name: { en: "Abdulrahman Alsahli", ar: "عبدالرحمن السهلي" }, ageYears: 55, birthDate: "1971-03-14", phone: "+966 56 318 2207", area: AREAS.malqa, address: { en: "Al Malqa · 15 Al Kharj St", ar: "الملقا · شارع الخرج 15" }, loc: at(200, 60) }),
  P({ id: "p-ghada", mrn: "210-357", name: { en: "Ghada Alomari", ar: "غادة العمري" }, ageYears: 41, birthDate: "1985-05-05", phone: "+966 50 265 4413", area: AREAS.olaya, address: { en: "Olaya · 20 Al Ulaya St · flat 3", ar: "العليا · شارع العليا 20 · شقة 3" }, loc: at(420, 330) }),
  P({ id: "p-sultan", mrn: "178-904", name: { en: "Sultan Alqarni", ar: "سلطان القرني" }, ageYears: 77, birthDate: "1949-08-02", phone: "+966 55 019 3378", area: AREAS.nakheel, address: { en: "Al Nakheel · 7 Al Sharq St", ar: "النخيل · شارع الشرق 7" }, loc: at(270, 340) }),
]
/**
 * Patients that came with requests from other modules (Appointments' home visits). The store supplies them (read-only,
 * worked out from the Appointments session when asked) instead of registering them while a snapshot is read.
 */
let linkedPatients: () => HcPatient[] = () => []
export const setLinkedPatients = (source: () => HcPatient[]) => {
  linkedPatients = source
}
export const patientOf = (id: string) => HC_PATIENTS.find((p) => p.id === id) ?? linkedPatients().find((p) => p.id === id)

/* ------------------------------------------------------------------ services people book */

/** Home-care services (New request): what each needs on board and how long it takes on site. */
export const SERVICES: { id: string; name: Bi; needs: Visit["needs"]; duration: number }[] = [
  { id: "vaccination", name: { en: "Vaccination", ar: "تطعيم" }, needs: ["coldBox", "nurse"], duration: 20 },
  { id: "insulin", name: { en: "Insulin start", ar: "بدء الإنسولين" }, needs: ["nurse", "glucoseMeter"], duration: 45 },
  { id: "wound", name: { en: "Wound dressing", ar: "غيار جرح" }, needs: ["woundKit"], duration: 30 },
  { id: "woundCare", name: { en: "Wound care + dressing change", ar: "عناية بالجرح وتغيير الضماد" }, needs: ["woundKit", "nurse"], duration: 35 },
  { id: "blood", name: { en: "Blood sample", ar: "سحب عينة دم" }, needs: ["labColdBox"], duration: 30 },
  { id: "oxygen", name: { en: "Oxygen check", ar: "فحص الأكسجين" }, needs: ["oxygen"], duration: 30 },
  { id: "iv", name: { en: "IV therapy", ar: "علاج وريدي" }, needs: ["ivPump"], duration: 40 },
  { id: "ivAntibiotics", name: { en: "IV antibiotics", ar: "مضاد حيوي وريدي" }, needs: ["ivPump"], duration: 40 },
  { id: "postOp", name: { en: "Post-op check + ECG", ar: "متابعة بعد العملية + تخطيط قلب" }, needs: ["ecg", "nurse"], duration: 40 },
  { id: "nebuliser", name: { en: "Nebuliser session", ar: "جلسة بخار" }, needs: ["nebuliser"], duration: 30 },
  { id: "catheter", name: { en: "Catheter change", ar: "تغيير القسطرة" }, needs: ["nurse"], duration: 30 },
]
const svc = (id: string) => SERVICES.find((s) => s.id === id)!

/* ------------------------------------------------------------------ ambulances */

const crew = (lead: [string, string, string], nurse: [string, string, string], driver: [string, string, string], phones: [string, string, string]) => {
  const m = (n: [string, string, string], role: "paramedic" | "nurse" | "driver", phone: string, isLead?: boolean) => ({
    name: { en: n[0], ar: n[1] },
    initials: n[2],
    role,
    phone,
    lead: isLead,
  })
  return [m(lead, "paramedic", phones[0], true), m(nurse, "nurse", phones[1]), m(driver, "driver", phones[2])]
}

/** AMB-02 drives from here to Sara (Figma route: up, east along the ring road, up to Al Yasmin): 36 steps = 6 min of ticks. */
export const AMB02_ROUTE = line(
  [
    [337, 192],
    [330, 150],
    [444, 145],
    [444, 83],
  ],
  36
)

export const AMBULANCES: Ambulance[] = [
  {
    id: "AMB-01",
    plate: "HTR 4821",
    base: "olaya",
    state: "atPatient",
    crew: crew(["Omar Alanazi", "عمر العنزي", "OA"], ["Huda Alamri", "هدى العمري", "HA"], ["Saad Alotaibi", "سعد العتيبي", "SA"], ["+966 55 300 1201", "+966 55 300 1202", "+966 55 300 1203"]),
    services: [{ key: "ecg", state: "ready" }, { key: "defib", state: "ready" }, { key: "oxygen", level: 32 }, { key: "ivPump", state: "ready" }, { key: "woundKit", state: "ready" }],
    shift: { from: hm("07:30"), to: hm("15:30") },
    queue: ["v-ibrahim", "v-aisha", "v-abdulrahman", "v-fahad", "v-saad"],
    home: OLAYA_BASE,
    route: [at(258, 57)],
    speed: 0,
    gpsAge: 8,
    checkedAt: hm("07:30"),
    checkedBy: { en: "Omar Alanazi", ar: "عمر العنزي" },
  },
  {
    id: "AMB-02",
    plate: "RKD 1907",
    base: "olaya",
    state: "onTheWay",
    crew: crew(["Ali Alqahtani", "علي القحطاني", "AQ"], ["Mona Alzahrani", "منى الزهراني", "MZ"], ["Turki Alanazi", "تركي العنزي", "TA"], ["+966 55 300 2201", "+966 55 300 2202", "+966 55 300 2203"]),
    services: [
      { key: "ecg", state: "ready" },
      { key: "defib", state: "ready" },
      { key: "oxygen", level: 88 },
      { key: "ivPump", state: "ready" },
      { key: "labColdBox", temp: 4 },
      { key: "woundKit", state: "restocked" },
    ],
    shift: { from: hm("07:30"), to: hm("15:30") },
    queue: ["v-noura", "v-sara", "v-khalid", "v-maha"],
    home: OLAYA_BASE,
    route: AMB02_ROUTE,
    speed: 48,
    gpsAge: 10,
    checkedAt: hm("07:30"),
    checkedBy: { en: "Ali Alqahtani", ar: "علي القحطاني" },
  },
  {
    id: "AMB-03",
    plate: "SNM 3354",
    base: "olaya",
    state: "onTheWay",
    crew: crew(["Khalid Alsaeed", "خالد السعيد", "KS"], ["Nouf Alrashidi", "نوف الرشيدي", "NR"], ["Fawaz Almalki", "فواز المالكي", "FM"], ["+966 55 300 3201", "+966 55 300 3202", "+966 55 300 3203"]),
    services: [{ key: "oxygen", level: 92 }, { key: "nebuliser", state: "ready" }, { key: "labColdBox", temp: 5 }, { key: "vaccineColdBox", temp: 5 }],
    shift: { from: hm("10:00"), to: hm("18:00") },
    queue: ["v-abdullah", "v-mansour", "v-hind"],
    home: OLAYA_BASE,
    route: [at(172, 239)],
    speed: 0,
    stoppedSince: hm("10:48"),
    stopReason: { en: "traffic", ar: "زحمة" },
    stopNear: { en: "King Fahd Rd", ar: "طريق الملك فهد" },
    gpsAge: 12,
    checkedAt: hm("10:00"),
    checkedBy: { en: "Khalid Alsaeed", ar: "خالد السعيد" },
  },
  {
    id: "AMB-04",
    plate: "KLB 6620",
    base: "olaya",
    state: "available",
    crew: crew(["Bader Alharthi", "بدر الحارثي", "BH"], ["Reema Alsahli", "ريما السهلي", "RS"], ["Majed Alqahtani", "ماجد القحطاني", "MQ"], ["+966 55 300 4201", "+966 55 300 4202", "+966 55 300 4203"]),
    services: [
      { key: "ecg", state: "ready" },
      { key: "defib", state: "ready" },
      { key: "oxygen", level: 100 },
      { key: "ventilator", state: "ready" },
      { key: "ivPump", state: "ready" },
      { key: "woundKit", state: "ready" },
      { key: "vaccineColdBox", temp: 4 },
    ],
    shift: { from: hm("07:00"), to: hm("19:00") },
    queue: ["v-nasser", "v-lama"],
    home: OLAYA_BASE,
    route: [OLAYA_BASE],
    speed: 0,
    gpsAge: 9,
    checkedAt: hm("07:00"),
    checkedBy: { en: "Bader Alharthi", ar: "بدر الحارثي" },
  },
  {
    id: "AMB-05",
    plate: "DMR 2048",
    base: "olaya",
    state: "maintenance",
    crew: [],
    services: [{ key: "ecg", state: "ready" }, { key: "defib", state: "ready" }, { key: "oxygen", state: "inService" }, { key: "woundKit", state: "ready" }],
    shift: { from: hm("07:30"), to: hm("15:30") },
    queue: [],
    home: at(600, 490),
    maintenance: { what: { en: "Oxygen system service", ar: "صيانة نظام الأكسجين" }, where: { en: "Al Malaz workshop", ar: "ورشة الملز" }, backAt: hm("14:00") },
  },
]
export const ambulanceOf = (id: string) => AMBULANCES.find((a) => a.id === id)

/* ------------------------------------------------------------------ visits */

type VisitIn = Omit<Visit, "service" | "needs" | "duration" | "date" | "window" | "requestedAt" | "etaAt" | "arrivedAt" | "doneAt" | "startedAt" | "leftAt"> & {
  svc: string
  window: [string, string]
  date?: string
  requestedAt: string
  etaAt?: string
  arrivedAt?: string
  doneAt?: string
  startedAt?: string
  leftAt?: string
}
const V = ({ svc: s, window: w, date, requestedAt, etaAt, arrivedAt, doneAt, startedAt, leftAt, ...v }: VisitIn): Visit => {
  const x = svc(s)
  return {
    ...v,
    service: x.name,
    needs: x.needs,
    duration: x.duration,
    date: date ?? HC_TODAY,
    window: { from: hm(w[0]), to: hm(w[1]) },
    requestedAt: hm(requestedAt),
    etaAt: etaAt ? hm(etaAt) : undefined,
    arrivedAt: arrivedAt ? hm(arrivedAt) : undefined,
    doneAt: doneAt ? hm(doneAt) : undefined,
    startedAt: startedAt ? hm(startedAt) : undefined,
    leftAt: leftAt ? hm(leftAt) : undefined,
  }
}

/** Today: 12 requests made today plus visits booked on earlier days. */
export const VISITS: Visit[] = [
  // Waiting to assign (3).
  V({ id: "v-reem", patientId: "p-reem", svc: "vaccination", area: AREAS.yasmin, window: ["14:00", "15:00"], priority: "routine", source: "nabdiApp", status: "waiting", requestedAt: "10:14" }),
  V({ id: "v-hessa", patientId: "p-hessa", svc: "insulin", area: AREAS.rawdah, window: ["15:00", "16:00"], priority: "high", source: "callCentre", status: "waiting", requestedAt: "09:52" }),
  V({ id: "v-yousef", patientId: "p-yousef", svc: "wound", area: AREAS.malaz, window: ["16:00", "17:00"], priority: "routine", source: "appointments", status: "waiting", requestedAt: "09:33" }),
  // AMB-02: Noura (done) · Sara (on the way) · Khalid · Maha.
  V({ id: "v-noura", patientId: "p-noura", svc: "ivAntibiotics", area: AREAS.malqa, window: ["09:00", "09:45"], priority: "routine", source: "appointments", status: "done", requestedAt: "07:30", ambulanceId: "AMB-02", arrivedAt: "09:01", doneAt: "09:41", token: "N7D4", opened: true }),
  V({ id: "v-sara", patientId: "p-sara", svc: "woundCare", area: AREAS.yasmin, window: ["10:30", "11:15"], priority: "routine", source: "nabdiApp", status: "onTheWay", requestedAt: "07:20", ambulanceId: "AMB-02", etaAt: "10:58", leftAt: "10:46", token: "8KQ2", opened: true }),
  V({ id: "v-khalid", patientId: "p-khalid", svc: "blood", area: AREAS.nakheel, window: ["11:45", "12:30"], priority: "routine", source: "appointments", status: "assigned", requestedAt: "08:40", ambulanceId: "AMB-02" }),
  V({ id: "v-maha", patientId: "p-maha", svc: "postOp", area: AREAS.rawdah, window: ["13:30", "14:15"], priority: "routine", source: "appointments", status: "assigned", requestedAt: "07:12", ambulanceId: "AMB-02" }),
  // AMB-03 (delayed on the way to Abdullah).
  V({ id: "v-abdullah", patientId: "p-abdullah", svc: "oxygen", area: AREAS.hittin, window: ["10:45", "11:30"], priority: "urgent", source: "nabdiApp", status: "onTheWay", requestedAt: "08:21", ambulanceId: "AMB-03", etaAt: "11:10", leftAt: "10:38", token: "T3HN" }),
  V({ id: "v-mansour", patientId: "p-mansour", svc: "nebuliser", area: AREAS.olaya, window: ["12:30", "13:15"], priority: "routine", source: "appointments", status: "assigned", requestedAt: "16:05", earlier: true, ambulanceId: "AMB-03" }),
  V({ id: "v-hind", patientId: "p-hind", svc: "vaccination", area: AREAS.malaz, window: ["13:45", "14:30"], priority: "routine", source: "nabdiApp", status: "assigned", requestedAt: "18:40", earlier: true, ambulanceId: "AMB-03" }),
  // AMB-01: three done this morning, Fahad now, Saad next (12:15 Hittin).
  V({ id: "v-ibrahim", patientId: "p-ibrahim", svc: "wound", area: AREAS.hittin, window: ["07:45", "08:30"], priority: "routine", source: "appointments", status: "done", requestedAt: "13:10", earlier: true, ambulanceId: "AMB-01", arrivedAt: "07:52", doneAt: "08:20", token: "K2PW", opened: true }),
  V({ id: "v-aisha", patientId: "p-aisha", svc: "postOp", area: AREAS.malqa, window: ["08:30", "09:15"], priority: "high", source: "callCentre", status: "done", requestedAt: "11:25", earlier: true, ambulanceId: "AMB-01", arrivedAt: "08:41", doneAt: "09:18", token: "R8LM", opened: false }),
  V({ id: "v-abdulrahman", patientId: "p-abdulrahman", svc: "nebuliser", area: AREAS.malqa, window: ["09:15", "10:00"], priority: "routine", source: "nabdiApp", status: "done", requestedAt: "20:02", earlier: true, ambulanceId: "AMB-01", arrivedAt: "09:30", doneAt: "09:58", token: "W5QD", opened: true }),
  V({ id: "v-fahad", patientId: "p-fahad", svc: "iv", area: AREAS.malqa, window: ["10:00", "11:00"], priority: "high", source: "callCentre", status: "atPatient", requestedAt: "07:58", ambulanceId: "AMB-01", arrivedAt: "10:34", startedAt: "10:34", token: "F4ZT", opened: true }),
  V({ id: "v-saad", patientId: "p-saad", svc: "catheter", area: AREAS.hittin, window: ["12:15", "13:00"], priority: "routine", source: "callCentre", status: "assigned", requestedAt: "07:05", ambulanceId: "AMB-01" }),
  // AMB-04: two done early, back at base.
  V({ id: "v-nasser", patientId: "p-nasser", svc: "postOp", area: AREAS.olaya, window: ["07:30", "08:15"], priority: "high", source: "nabdiApp", status: "done", requestedAt: "06:40", ambulanceId: "AMB-04", arrivedAt: "07:38", doneAt: "08:14", token: "H9VC", opened: true }),
  V({ id: "v-lama", patientId: "p-lama", svc: "iv", area: AREAS.nakheel, window: ["08:30", "09:30"], priority: "routine", source: "nabdiApp", status: "done", requestedAt: "06:55", ambulanceId: "AMB-04", arrivedAt: "08:41", doneAt: "09:20", token: "J6XB", opened: false }),
]

/** Past visits (History): done and cancelled, the last six days. */
export const PAST_VISITS: Visit[] = [
  V({ id: "h-01", patientId: "p-khalid", svc: "blood", area: AREAS.nakheel, window: ["11:00", "11:45"], date: daysAgo(1), priority: "routine", source: "appointments", status: "done", requestedAt: "08:10", ambulanceId: "AMB-02", arrivedAt: "11:06", doneAt: "11:31", token: "A1B2", opened: true }),
  V({ id: "h-02", patientId: "p-sultan", svc: "oxygen", area: AREAS.nakheel, window: ["09:30", "10:15"], date: daysAgo(1), priority: "urgent", source: "callCentre", status: "done", requestedAt: "08:52", ambulanceId: "AMB-03", arrivedAt: "10:27", doneAt: "10:55", token: "C3D4", opened: true }),
  V({ id: "h-03", patientId: "p-ghada", svc: "iv", area: AREAS.olaya, window: ["13:00", "14:00"], date: daysAgo(1), priority: "routine", source: "nabdiApp", status: "cancelled", requestedAt: "09:40", ambulanceId: "AMB-04", cancelReason: { en: "Patient went to the clinic", ar: "المريضة راحت العيادة" } }),
  V({ id: "h-04", patientId: "p-maha", svc: "wound", area: AREAS.rawdah, window: ["10:00", "10:45"], date: daysAgo(2), priority: "routine", source: "appointments", status: "done", requestedAt: "07:20", ambulanceId: "AMB-02", arrivedAt: "10:02", doneAt: "10:30", token: "E5F6", opened: false }),
  V({ id: "h-05", patientId: "p-abdullah", svc: "oxygen", area: AREAS.hittin, window: ["15:00", "15:45"], date: daysAgo(2), priority: "high", source: "nabdiApp", status: "done", requestedAt: "12:15", ambulanceId: "AMB-03", arrivedAt: "15:58", doneAt: "16:24", token: "G7H8", opened: true }),
  V({ id: "h-06", patientId: "p-reem", svc: "vaccination", area: AREAS.yasmin, window: ["16:00", "17:00"], date: daysAgo(3), priority: "routine", source: "nabdiApp", status: "done", requestedAt: "10:05", ambulanceId: "AMB-04", arrivedAt: "16:12", doneAt: "16:30", token: "J9K1", opened: true }),
  V({ id: "h-07", patientId: "p-hind", svc: "catheter", area: AREAS.malaz, window: ["08:00", "08:45"], date: daysAgo(4), priority: "routine", source: "callCentre", status: "cancelled", requestedAt: "07:30", cancelReason: { en: "No unit with the kit in the window", ar: "ما فيه سيارة فيها المعدات بالوقت" } }),
  V({ id: "h-08", patientId: "p-fahad", svc: "iv", area: AREAS.malqa, window: ["10:00", "11:00"], date: daysAgo(4), priority: "high", source: "callCentre", status: "done", requestedAt: "08:00", ambulanceId: "AMB-01", arrivedAt: "10:20", doneAt: "11:02", token: "L2M3", opened: false }),
  V({ id: "h-09", patientId: "p-noura", svc: "ivAntibiotics", area: AREAS.malqa, window: ["09:00", "09:45"], date: daysAgo(5), priority: "routine", source: "appointments", status: "done", requestedAt: "07:15", ambulanceId: "AMB-02", arrivedAt: "09:04", doneAt: "09:44", token: "N4P5", opened: true }),
  V({ id: "h-10", patientId: "p-nasser", svc: "postOp", area: AREAS.olaya, window: ["07:30", "08:15"], date: daysAgo(6), priority: "high", source: "nabdiApp", status: "done", requestedAt: "06:45", ambulanceId: "AMB-04", arrivedAt: "07:41", doneAt: "08:16", token: "Q6R7", opened: true }),
]

/** Hospital line on tracking messages and the public page when Settings has none. */
export const HOSPITAL_PHONE = "920 001 234"
/** Short-link host on the SMS / WhatsApp (it redirects to `/t?token=`). */
export const LINK_HOST = "alnoor.care/t/"
