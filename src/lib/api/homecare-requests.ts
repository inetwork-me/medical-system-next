import { api } from "./client.ts"
import type { ApiHomeOverdue } from "./home-visits.ts"
import type { ApiHomecareService, ApiHomecareUnitStatus } from "./homecare-units.ts"

/** Home care > Requests (HOM-02): shapes and calls of /api/homecare/requests (docs/api/homecare-requests.md in the API repo). */
export type ApiHomecareNeed = ApiHomecareService | "nurse" | "glucose_meter"
export type ApiHomecareRequestFilter = "all" | "waiting" | "assigned" | "done"
export type ApiHomecareRequestStatus = "waiting_order" | "waiting" | "assigned" | "on_the_way" | "at_patient" | "done" | "not_home" | "cancelled"
export type ApiHomecareRequestSource = "call" | "appointments" | "nabdi_app"
export type ApiHomecareRequestPriority = "urgent" | "high" | "routine"
export type ApiHomecareCancelReason = "patient" | "not_home" | "hospital" | "no_unit" | "mistake" | "other"

export type ApiHomecareRequest = {
  /** "HV-2701-0004", given by the server. */
  number: string
  /** Sent back with every change: a change of somebody else in between is refused. */
  version: number
  status: ApiHomecareRequestStatus
  source: ApiHomecareRequestSource
  priority: ApiHomecareRequestPriority
  requested_at: string
  date: string
  /** Of an earlier day and still waiting. */
  older: boolean
  patient: { id: number; name_en: string | null; name_ar: string | null; age: number | null; guardian: string | null }
  service: { id: number; name_en: string; name_ar: string; needs: ApiHomecareNeed[] }
  needs: ApiHomecareNeed[]
  minutes: number
  address_id: number | null
  district: string
  window_from: string
  window_to: string
  unit: { id: number; number: string } | null
  planned_at: string | null
  /** The number of the ambulance the server suggests. */
  suggested: string | null
  order: { type: string; number: string } | null
  told_at: string | null
  cancel_reason: ApiHomecareCancelReason | null
}

export type ApiHomecareRequestList = {
  data: ApiHomecareRequest[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    counts: Record<ApiHomecareRequestFilter, number>
    cards: {
      today: number
      sources: { call: number; appointments: number }
      waiting: number
      oldest_minutes: number | null
      on_the_way: number
      at_patient: number
      /** Average minutes from request to first assignment today; null while nothing is assigned. */
      assign_minutes: number | null
      assign_target: number
    }
    /** Home visits by a nurse or therapist that should have ended half an hour ago (D440). */
    home_overdue: ApiHomeOverdue[]
  }
}
export type ApiHomecareRequestLater = { data: ApiHomecareRequest[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiHomecareRequestService = { id: number; name_en: string; name_ar: string; minutes: number; /** The cash price of today. */ fee_sar: number; needs: ApiHomecareNeed[]; needs_order: boolean }
export type ApiHomecareRequestLookups = {
  data: ApiHomecareRequestService[]
  meta: {
    clinic_id: number | null
    today: string
    days_ahead: number
    /** The starts of the one-hour windows of each weekday, 0 is Sunday. */
    week: Record<string, string[]>
    closed: string[]
  }
}
export type ApiHomecareRequestPatient = { id: number; mrn: string; name_en: string | null; name_ar: string | null; age: number | null }

export type ApiPatientAddressLabel = "home" | "work" | "family" | "other"
export type ApiPatientAddress = {
  id: number
  label: ApiPatientAddressLabel
  city: string | null
  district: string
  street: string | null
  access: string | null
  has_pin: boolean
  is_default: boolean
  /** It has the district and the street a visit needs. */
  complete: boolean
}
export type ApiPatientAddressInput = { label: ApiPatientAddressLabel; district: string; street: string; access?: string; lat?: number; lng?: number }

export type ApiHomecareRequestInput = {
  patient_id: number
  service_id: number
  priority: ApiHomecareRequestPriority
  date: string
  /** The start of the window, clinic time, "10:00". */
  from: string
  address_id: number
  needs?: ApiHomecareNeed[]
  /** The number of a signed prescription, lab order or visit note. */
  order?: string
  confirm_overlap?: boolean
  /** From Appointments > New appointment, with what its form asks. */
  source?: "appointments"
  phone?: string
  access?: string
  fee_km?: number
}
export type ApiHomecareRequestChange = { version: number; date?: string; from?: string; priority?: ApiHomecareRequestPriority; address_id?: number; needs?: ApiHomecareNeed[]; confirm_overlap?: boolean }

export type ApiHomecareRequestSlot = {
  /** How many stops of the queue come before it. */
  place: number
  after: { name_en: string | null; name_ar: string | null } | null
  at: string
  fits: boolean
  delays_others: boolean
  same_area: boolean
}
export type ApiHomecareRequestOption = {
  id: number
  number: string
  base: string
  status: ApiHomecareUnitStatus
  recommended: boolean
  blocked: { reason: "maintenance" | "no_crew" | "missing" | "not_ready" | "oxygen_low" | "cold_out"; need?: ApiHomecareNeed; back_at?: string } | null
  no_check: boolean
  visits_left: number
  /** The suggested place. */
  place: number | null
  slots: ApiHomecareRequestSlot[]
}
export type ApiHomecareRequestOptions = { data: ApiHomecareRequestOption[]; meta: { request: ApiHomecareRequest; windows: string[] } }

type One = { data: ApiHomecareRequest }
const BASE = "/api/homecare/requests"
const of = (number: string) => `${BASE}/${encodeURIComponent(number)}`
const next = (page: number) => (page > 1 ? page : undefined)

export const listHomecareRequests = (filter: ApiHomecareRequestFilter, page: number, signal?: AbortSignal) =>
  api.get<ApiHomecareRequestList>(BASE, { query: { filter: filter === "all" ? undefined : filter, page: next(page) }, signal })
export const listHomecareRequestsLater = (page: number, signal?: AbortSignal) => api.get<ApiHomecareRequestLater>(`${BASE}/later`, { query: { page: next(page) }, signal })
export const getHomecareRequestLookups = (signal?: AbortSignal) => api.get<ApiHomecareRequestLookups>("/api/homecare/lookups/services", { signal })
export const findHomecareRequestPatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiHomecareRequestPatient[] }>("/api/homecare/lookups/patients", { query: { q }, signal })
export const listPatientAddresses = (patient: number, signal?: AbortSignal) => api.get<{ data: ApiPatientAddress[] }>(`/api/patients/${patient}/addresses`, { signal })
export const addPatientAddress = (patient: number, body: ApiPatientAddressInput) => api.post<{ data: ApiPatientAddress }>(`/api/patients/${patient}/addresses`, body)
export const createHomecareRequest = (body: ApiHomecareRequestInput, key: string) => api.post<One>(BASE, { ...body, request_key: key })
export const changeHomecareRequest = (number: string, body: ApiHomecareRequestChange) => api.patch<One & { meta: { unassigned: boolean } }>(of(number), body)
export const linkHomecareRequestOrder = (number: string, body: { order: string; version: number }) => api.post<One>(`${of(number)}/order`, body)
export const getHomecareRequestOptions = (number: string, from: string | null, signal?: AbortSignal) => api.get<ApiHomecareRequestOptions>(`${of(number)}/options`, { query: { from: from ?? undefined }, signal })
export const assignHomecareRequest = (number: string, body: { unit_id: number; place: number; from: string; agreed?: boolean; version: number }) => api.post<One>(`${of(number)}/assign`, body)
export const tellHomecareRequest = (number: string) => api.post<One>(`${of(number)}/told`)
export const cancelHomecareRequest = (number: string, body: { reason: ApiHomecareCancelReason; crew_called?: boolean; version: number }) => api.post<One>(`${of(number)}/cancel`, body)
