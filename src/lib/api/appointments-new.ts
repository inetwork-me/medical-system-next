import { api } from "./client.ts"
import type { ApiHomeFeeBand } from "./home-visits.ts"

/** Appointments > New appointment (APT-03): shapes and calls of the booking form (docs/api/appointments-new.md in the API repo). */

export type ApiBookingPatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  initials: string
  age: number | null
  guardian: { name: string } | null
  insurance: { insurer_en: string; insurer_ar: string; class_en: string | null; class_ar: string | null } | null
  /** Where the file was registered; `other_branch` is true when that is not the session branch (D89). */
  branch: { id: number; name_en: string; name_ar: string } | null
  other_branch: boolean
  /** Always null until Billing is built. */
  balance: number | null
}

export type ApiBookingDoctor = {
  id: number
  name_en: string
  name_ar: string
  title_en: string | null
  title_ar: string | null
  initials: string
  /** The nurses and therapists of the home visits come with `place=home`. */
  role: "doctor" | "nurse" | "therapist"
  clinic: { id: number | null; name_en: string | null; name_ar: string | null }
}

export type ApiBookingService = { id: number; /** "PT-ASSESS" is the first assessment, the one visit of physiotherapy without a plan. */ code: string | null; name_en: string; name_ar: string; minutes: number; fee_sar: number }

export type ApiBookingOptions = {
  doctor_id: number | null
  doctors: ApiBookingDoctor[]
  services: ApiBookingService[]
  /** 0 is Sunday. */
  working_weekdays: number[]
  /** The last day the clinic books (YYYY-MM-DD), or null when there is no limit. */
  last_date: string | null
  /** The branch's home visits (HOM-06). */
  home: { on: boolean; arrival_minutes: number; buffer_minutes: number; fee_bands: ApiHomeFeeBand[] }
}

export type ApiSlot = {
  start: string
  end: string
  held: boolean
  past: boolean
  taken: boolean
  /** Kept free for the way to or from another home visit. */
  travel?: boolean
  conflict: { start: string; end: string; patient_name_en: string | null; patient_name_ar: string | null } | null
}

export type ApiSlotsDay = { date: string; reason: "not_working" | "leave" | "closed" | "too_far" | null; minutes: number; step: number; slots: ApiSlot[] }

export type NewAppointmentInput = {
  patient_id: number
  doctor_id: number
  service_id: number
  date: string
  start: string
  telehealth: boolean
  sms_reminder: boolean
  whatsapp_reminder: boolean
  note: string | null
  double_book_reason: string | null
  home?: { address_id: number; phone: string; access: string | null; fee_km: number }
}

export type ApiBookedAppointment = {
  id: number
  patient: { id: number; name_en: string; name_ar: string }
  doctor: { id: number; name_en: string; name_ar: string }
  date: string
  start: string
  end: string
  status: string
  telehealth: boolean
  double_booked: boolean
  reminder: boolean
}

export const searchBookingPatients = (q: string, signal?: AbortSignal) =>
  api.get<{ data: ApiBookingPatient[] }>("/api/patients/search", { query: { q, limit: 5 }, signal })

export const getBookingOptions = (doctorId?: number, home?: boolean, signal?: AbortSignal) =>
  api.get<{ data: ApiBookingOptions }>("/api/appointments/booking-options", { query: { doctor_id: doctorId, place: home ? "home" : undefined }, signal })

export const getBookingSlots = (doctorId: number, date: string, minutes: number | undefined, home?: boolean, signal?: AbortSignal) =>
  api.get<{ data: ApiSlotsDay }>(`/api/doctors/${doctorId}/slots`, { query: { date, minutes, home: home ? 1 : undefined }, signal })

export const bookAppointment = (body: NewAppointmentInput) => api.post<{ data: ApiBookedAppointment }>("/api/appointments", body)
