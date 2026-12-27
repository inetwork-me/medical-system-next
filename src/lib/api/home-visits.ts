import type { ApiApptRow } from "./appointments.ts"
import { api } from "./client.ts"
import type { ApiHomecareResult, ApiHomecareSite, ApiHomecareVisitForm } from "./homecare-day.ts"

/** Home visits by a nurse or therapist (HOM-06): shapes and calls of the settings card, the steps of a visit and the clinic page (docs/api/homecare-home-visits.md in the API repo). */
export type ApiHomeFeeBand = { max_km: number; fee: number }

export type ApiHomeVisitSettings = {
  on: boolean
  radius_km: number
  buffer_minutes: number
  arrival_minutes: number
  fee_bands: ApiHomeFeeBand[]
  staff_ids: number[]
  service_ids: number[]
  /** Who can be ticked: the active nurses and therapists of the branch. */
  staff: { id: number; name_en: string; name_ar: string; title_en: string | null; title_ar: string | null; role: "nurse" | "therapist" }[]
  /** What can be ticked, with who does it. */
  services: { id: number; name_en: string; name_ar: string; role: "nurse" | "therapist"; minutes: number; fee_sar: number }[]
}
export type ApiHomeVisitSettingsInput = Omit<ApiHomeVisitSettings, "staff" | "services">
/** One of the bookings of a 422 `home_bookings_first` (the first 20). */
export type ApiHomeOpenBooking = { appointment_id: number; date: string; time: string; staff_en: string; staff_ar: string }

export type ApiHomeVisitStatus = "assigned" | "on_the_way" | "at_patient" | "done" | "not_home" | "cancelled"

/** Somebody who should have finished half an hour ago (D440). `until` is the clinic's clock, "11:30". */
export type ApiHomeOverdue = { appointment_id: number; name_en: string; name_ar: string; phone: string | null; until: string }

/** The home side of one appointment, null for a visit at the clinic. */
export type ApiHomeVisitDetail = {
  number: string
  status: ApiHomeVisitStatus
  address_id: number | null
  role: "nurse" | "therapist" | "doctor"
  address: { label: "home" | "work" | "family" | "other"; district: string; street: string | null; lat: number | null; lng: number | null }
  access: string | null
  phone: string | null
  fee: number
  fee_km: number
  /** Who picked the fee band. */
  fee_by: string | null
  needs_adult: boolean
  /** Only for the nurse or therapist of the visit. */
  birth_date: string | null
  left_at: string | null
  arrived_at: string | null
  done_at: string | null
  overdue: { phone: string | null; until: string } | null
  /** What this user may do now. */
  can: { leave: boolean; arrive: boolean; not_home: boolean; finish: boolean }
}

export type ApiHomeVisitForm = ApiHomecareVisitForm & {
  /** Set when the visit is a session of a plan of care: its note is written in Physiotherapy. */
  session_id: number | null
  exercises: { id: number; code: string | null; name_en: string; name_ar: string; sets: number | null; reps: number | null }[] | null
}

export type ApiHomeFinishInput = {
  result?: ApiHomecareResult
  note: string | null
  vaccine?: { batch_id: number | null; site: ApiHomecareSite | null; watched: boolean }
  pain_before?: number | null
  pain_after?: number | null
  exercises?: number[]
  reviewed: boolean
  pin?: string
  /** The next session of the plan, at the same time (YYYY-MM-DD). */
  next_date?: string
  payment?: { method: "mada" | "cash"; receipt?: string }
}

export type ApiClinicHomeVisit = {
  id: number
  /** Null for a visit by ambulance. */
  appointment_id: number | null
  /** Null until an ambulance is chosen and planned. */
  time: string | null
  patient: { name_en: string; name_ar: string }
  district: string
  service: { en: string; ar: string }
  staff: { name_en: string; name_ar: string } | null
  /** "AMB-01" for a visit by ambulance. */
  unit: string | null
  status: ApiHomeVisitStatus | "waiting" | "waiting_order"
}
export type ApiClinicHomeCounts = { done: number; today: number; on_the_way: number; left: number; staff: number }
export type ApiClinicHomeVisits = { data: ApiClinicHomeVisit[]; meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiClinicHomeCounts } }

type Changed = { data: ApiApptRow }
const step = (id: number) => `/api/appointments/${id}/home`
const settings = (branch: number) => `/api/settings/branches/${branch}/home-visits`

export const getHomeVisitSettings = (branch: number, signal?: AbortSignal) => api.get<{ data: ApiHomeVisitSettings }>(settings(branch), { signal })
export const saveHomeVisitSettings = (branch: number, body: ApiHomeVisitSettingsInput) => api.put<{ data: ApiHomeVisitSettings }>(settings(branch), body)

export const leaveForHomeVisit = (id: number) => api.post<Changed>(`${step(id)}/leave`)
export const arriveAtHomeVisit = (id: number, body: { confirmed: true; adult_name?: string; adult_relation?: string }) => api.post<Changed>(`${step(id)}/arrive`, body)
export const notHomeForHomeVisit = (id: number, body: { called: true; waited: number }) => api.post<Changed>(`${step(id)}/not-home`, body)
export const getHomeVisitForm = (id: number, signal?: AbortSignal) => api.get<{ data: ApiHomeVisitForm }>(`${step(id)}/form`, { signal })
export const finishHomeVisit = (id: number, body: ApiHomeFinishInput) => api.post<Changed & { meta: { paid: number | null; next: { id: number; date: string } | null } }>(`${step(id)}/finish`, body)

export const listClinicHomeVisits = (clinic: string, page: number, signal?: AbortSignal) =>
  api.get<ApiClinicHomeVisits>(`/api/clinics/${encodeURIComponent(clinic)}/home-visits`, { query: { page: page > 1 ? page : undefined }, signal })
