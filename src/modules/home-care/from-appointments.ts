/**
 * Appointments › Home visits → Home care requests (v16.0). Pure TS (no React, no JSON) so it can be unit-tested.
 *
 * A home visit booked in Appointments (`book()` with `a.home`, the one booking path) becomes a Home care request with
 * `source: "appointments"`; nothing is booked twice. Home care derives these at read time from Appointments' seed and the
 * session's bookings (see ./store.ts), and only while Appointments is on for the branch.
 *
 * Demo clocks: each module's designs count from their own "today" (Appointments 16 Nov, Home care 23 Nov). A visit keeps
 * its distance from Appointments' today, so a visit booked for Appointments' today is a request for Home care's today, and
 * one booked two days ahead is two days ahead here too.
 */
import type { Bi, Clock, HcPatient, NeedKey, Visit, VisitStatus } from "./types"

/** The parts of an Appointments home visit the mapping reads (a structural subset of `Appointment`). */
export type ApptHomeIn = {
  id: string
  date: string
  start: Clock
  duration: number
  patient: Bi | null
  reason: Bi | null
  status: string
  home?: {
    addressId: string
    kind: "vaccine" | "physio"
    service: string
    phone: string
    bookedOn: string
    status: "booked" | "onTheWay" | "arrived" | "completed" | "notHome"
  }
}
/** The address the visit goes to (Appointments' `PatientAddress`, the parts read). */
export type ApptAddressIn = { patientId: string; district: Bi; street?: Bi; lat: number; lng: number }
/** What the patient record adds (Patients module), when it's on. */
export type ApptPatientIn = { mrn: string; ageYears: number; sex: "m" | "f"; birthDate: string; email?: string; guardian?: HcPatient["guardian"] }

/** What the ambulance must carry for each kind of Appointments home visit. */
export const NEEDS_BY_KIND: Record<"vaccine" | "physio", NeedKey[]> = {
  // A vaccine needs a cold box (either one) and a nurse to give it.
  vaccine: ["coldBox", "nurse"],
  // A physio session needs no equipment on board: the therapist works with what's at home.
  physio: [],
}
const SERVICE_BY_KIND: Record<"vaccine" | "physio", Bi> = {
  vaccine: { en: "Vaccination", ar: "تطعيم" },
  physio: { en: "Physiotherapy session", ar: "جلسة علاج طبيعي" },
}
/** The window the patient was promised: from the booked time, at least 45 min wide. */
const MIN_WINDOW = 45

const DAY = 86_400_000
const dayNo = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)

/** Appointments' date moved onto Home care's clock (same distance from each module's today). */
export const shiftDate = (date: string, apptToday: string, hcToday: string) => isoOf(dayNo(hcToday) + dayNo(date) - dayNo(apptToday))

/** Home care's status for an Appointments home visit, or null when Home care has nothing to do with it. */
export function statusOf(a: ApptHomeIn): VisitStatus | null {
  if (!a.home || a.status === "cancelled" || a.status === "noShow") return null
  if (a.home.status === "booked") return "waiting"
  if (a.home.status === "completed") return "done"
  if (a.home.status === "notHome") return "cancelled"
  // On the way / arrived: the home nurse or therapist is already handling it in Appointments; no ambulance needed.
  return null
}

export const visitIdOf = (apptId: string) => `appt-${apptId}`
export const patientIdOf = (patientId: string) => `appt-p-${patientId}`

/**
 * The Home care request for an Appointments home visit (null when there's nothing for Home care to do). The service is
 * the visit's reason as booked; `needs` follow the kind (vaccine → cold box + nurse).
 */
export function visitFromAppointment(a: ApptHomeIn, addr: ApptAddressIn, clocks: { apptToday: string; hcToday: string }): Visit | null {
  const status = statusOf(a)
  if (!status || !a.home) return null
  const date = shiftDate(a.date, clocks.apptToday, clocks.hcToday)
  const bookedOn = shiftDate(a.home.bookedOn, clocks.apptToday, clocks.hcToday)
  const kind = a.home.kind
  return {
    id: visitIdOf(a.id),
    patientId: patientIdOf(addr.patientId),
    service: a.reason ?? SERVICE_BY_KIND[kind],
    needs: NEEDS_BY_KIND[kind],
    area: addr.district,
    window: { from: a.start, to: a.start + Math.max(MIN_WINDOW, a.duration) },
    duration: Math.max(15, a.duration),
    priority: "routine",
    source: "appointments",
    status,
    date,
    // Booked ahead: requested on an earlier day (not counted in "Requests today"); the desk books in the morning.
    requestedAt: bookedOn < date ? 8 * 60 : Math.max(0, a.start - 60),
    ...(bookedOn < date && { earlier: true }),
    ...(status === "cancelled" && { cancelReason: { en: "Patient wasn't home", ar: "المريض ما كان بالبيت" } }),
  }
}

/** The Home care patient for it: the name and phone as booked, the area and pin of the address, the record's facts. */
export function patientFromAppointment(a: ApptHomeIn, addr: ApptAddressIn, info?: ApptPatientIn): HcPatient {
  const name = a.patient ?? { en: "Patient", ar: "مريض" }
  const first = (s: string) => s.split(" ")[0]
  const initial = (s: string) => {
    const parts = s.split(" ")
    return parts.length > 1 ? ` ${parts[parts.length - 1].replace(/^(Al-|ال)/, "").charAt(0)}.` : ""
  }
  return {
    id: patientIdOf(addr.patientId),
    mrn: info?.mrn ?? addr.patientId,
    name,
    short: { en: `${first(name.en)}${initial(name.en)}`, ar: first(name.ar) },
    ageYears: info?.ageYears ?? 40,
    sex: info?.sex ?? "m",
    birthDate: info?.birthDate ?? "1986-01-01",
    phone: a.home?.phone,
    ...(info?.email && { email: info.email }),
    // Children: everything goes to the guardian.
    ...(info?.guardian && (info.ageYears ?? 99) < 18 && { guardian: info.guardian }),
    area: addr.district,
    address: addr.street ? { en: `${addr.street.en}, ${addr.district.en}`, ar: `${addr.street.ar}، ${addr.district.ar}` } : addr.district,
    loc: { lat: addr.lat, lng: addr.lng },
  }
}
