import { api } from "./client.ts"
import type { ApiHomecareNeed, ApiHomecareRequestStatus } from "./homecare-requests.ts"
import type { ApiHomecareCrew, ApiHomecareCrewRole, ApiHomecareShift, ApiHomecareUnit } from "./homecare-units.ts"

/** Home care > Ambulance (HOM-03): shapes and calls of the day of one ambulance and the steps of its visits (docs/api/homecare-ambulance-day.md in the API repo). */
export type ApiHomecareStepsOff = "maintenance" | "no_crew" | "not_started" | "no_check"

export type ApiHomecareDayVisit = {
  number: string
  version: number
  status: Exclude<ApiHomecareRequestStatus, "waiting" | "waiting_order">
  /** `age` is null for the driver; `phone` is the guardian's for a patient under 18. */
  patient: { name_en: string | null; name_ar: string | null; age: number | null; minor: boolean; phone: string | null }
  /** What the nurse or paramedic compares at the door, until the patient is confirmed. */
  identity: { birth_date: string | null; adults: { name: string; relation: string | null }[] } | null
  district: string
  street: string | null
  access: string | null
  /** What the patient wrote on the tracking page about finding the door (HOM-07). */
  gate_directions: string | null
  gate_directions_at: string | null
  /** Null for the driver. */
  service_en: string | null
  service_ar: string | null
  needs: ApiHomecareNeed[] | null
  order_missing: boolean
  window_from: string
  window_to: string
  minutes: number
  planned_at: string | null
  arrived_at: string | null
  done_at: string | null
  late: boolean
  told_at: string | null
  /** How long the last step can still be taken back. */
  undo_seconds: number
}

export type ApiHomecareDay = {
  data: Omit<ApiHomecareUnit, "shift"> & {
    shift: (Omit<ApiHomecareShift, "crew"> & { crew: (ApiHomecareCrew & { phone: string | null })[] }) | null
    visits: ApiHomecareDayVisit[]
  }
  meta: {
    /** After a new order: how many patients now fall after their window. */
    late?: number
    steps_off: ApiHomecareStepsOff | null
    /** The job of the user in today's shift. */
    role: ApiHomecareCrewRole | null
    can: { reorder: boolean; leave: boolean; arrive: boolean; not_home: boolean; finish: boolean }
  }
}

export type ApiHomecareMeasure = "bp_systolic" | "bp_diastolic" | "pulse" | "temp_c" | "spo2" | "glucose"
export type ApiHomecareResult = "done" | "partly" | "refused"
export type ApiHomecareSite = "left_arm" | "right_arm" | "left_thigh" | "right_thigh"
export type ApiHomecareAction = "doctor" | "ambulance" | "again"
export type ApiHomecareBatch = { id: number; name_en: string; name_ar: string; batch_no: string; expires_on: string }
export type ApiHomecareTubeType = "gold" | "lav" | "blue" | "grey" | "green" | "red" | "urine"

export type ApiHomecareVisitDraft = {
  result?: ApiHomecareResult | null
  note: string | null
  measures?: Partial<Record<ApiHomecareMeasure, number | null>> | null
  vaccine?: { batch_id?: number | null; site?: ApiHomecareSite | null; watched?: boolean | null } | null
  drugs?: { item_id: number; given: boolean; reason?: string | null; batch_id?: number | null }[] | null
  pain_before?: number | null
  pain_after?: number | null
  tubes?: number[] | null
  action?: { kind?: ApiHomecareAction | null; name?: string | null; time?: string | null } | null
}

export type ApiHomecareVisitForm = {
  number: string
  arrived_at: string | null
  patient: { name_en: string | null; name_ar: string | null; age: number | null; allergies: string[]; no_known_allergies: boolean }
  service_en: string
  service_ar: string
  order: { type: string; number: string } | null
  /** Null when the service is not a vaccine. */
  vaccines: ApiHomecareBatch[] | null
  drugs: { item_id: number; name_en: string; name_ar: string; dose: string | null; route: string | null; instructions: string | null; batches: ApiHomecareBatch[] }[]
  wound: boolean
  tubes: { no: number; type: ApiHomecareTubeType; barcode: string | null }[] | null
  /** Lowest and highest by measure, as the Medical director set them; empty when nothing is set. */
  limits: Partial<Record<ApiHomecareMeasure, [number | null, number | null]>>
  watch_minutes: number
  pin_required: boolean
  draft: (ApiHomecareVisitDraft & { mine: boolean }) | null
  payment: { amount: number; paid: boolean } | null
}

const visit = (number: string) => `/api/homecare/visits/${encodeURIComponent(number)}`

export const getHomecareDay = (unit: number, signal?: AbortSignal) => api.get<ApiHomecareDay>(`/api/homecare/units/${unit}/day`, { signal })
/** `before` is the order the page showed: an order somebody else changed meanwhile is refused. */
export const orderHomecareQueue = (unit: number, before: string[], order: string[]) => api.put<ApiHomecareDay>(`/api/homecare/units/${unit}/queue`, { before, order })
export const stepHomecareVisit = (number: string, step: "leave" | "undo" | "seen" | "told") => api.post<ApiHomecareDay>(`${visit(number)}/${step}`)
/** The nurse or paramedic confirms the patient with it, also after the driver's Arrived; the driver sends nothing. */
export const arriveHomecareVisit = (number: string, body: { confirmed?: true; adult_name?: string; adult_relation?: string }) => api.post<ApiHomecareDay>(`${visit(number)}/arrive`, body)
export const notHomeHomecareVisit = (number: string, body: { called: true; waited: number }) => api.post<ApiHomecareDay>(`${visit(number)}/not-home`, body)
export const getHomecareVisitForm = (number: string, signal?: AbortSignal) => api.get<{ data: ApiHomecareVisitForm }>(`${visit(number)}/form`, { signal })
export const saveHomecareVisitForm = (number: string, body: ApiHomecareVisitDraft) => api.put<{ data: { saved_at: string } }>(`${visit(number)}/form`, body)
export const finishHomecareVisit = (number: string, body: ApiHomecareVisitDraft & { result: ApiHomecareResult; reviewed: boolean; pin?: string }) => api.post<ApiHomecareDay>(`${visit(number)}/finish`, body)
export const payHomecareVisit = (number: string, body: { method: "mada" | "cash"; receipt?: string }) => api.post<{ data: { invoice: string; amount: number; paid: boolean } }>(`${visit(number)}/payment`, body)
