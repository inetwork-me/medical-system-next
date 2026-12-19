import { api } from "./client.ts"
import type { ApiNotePatient } from "./records-note.ts"

/** Records > Prescription (REC-08): shapes and calls of one prescription of a visit (docs/api/records-prescription.md in the API repo). */

type Person = { id: number; name_en: string; name_ar: string }

export type ApiRxDose = "half" | "one" | "two"
export const RX_DOSES: ApiRxDose[] = ["half", "one", "two"]
export type ApiRxFrequency = "morning" | "night" | "after_food" | "twice" | "thrice" | "as_needed"
export const RX_FREQUENCIES: ApiRxFrequency[] = ["morning", "night", "after_food", "twice", "thrice", "as_needed"]
export const RX_DAYS = [7, 14, 30, 60, 90] as const
export type ApiRxStatus = "draft" | "sent" | "dispensed" | "expired"
export type ApiRxSeverity = "minor" | "moderate" | "major"

export type ApiRxMedicine = {
  id: number
  name_en: string
  name_ar: string
  brand_en: string | null
  brand_ar: string | null
  form: string | null
  route: string | null
  group: string | null
}

export type ApiRxItem = { id: number; medicine: ApiRxMedicine; dose: ApiRxDose; frequency: ApiRxFrequency; days: number; qty: number | null; is_new: boolean }

export type ApiRxAllergyHit = { medicine_id: number; allergy: string }
export type ApiRxInteraction = {
  key: string
  severity: ApiRxSeverity
  a: { id: number; name_en: string; name_ar: string }
  b: { id: number; name_en: string; name_ar: string }
  text_en: string
  text_ar: string
  advice_en: string
  advice_ar: string
}
export type ApiRxChecks = { allergy: ApiRxAllergyHit[]; interactions: ApiRxInteraction[]; allergies_checked: string[] }

export type ApiRxOpen = {
  restricted: false
  prescription: {
    no: string
    status: ApiRxStatus
    refills: number
    valid_days: number
    valid_until: string | null
    sent_at: string | null
    dispensed_at: string | null
    code: string | null
    pharmacist_note: string | null
    acknowledged: string[]
    by: Person | null
    items: ApiRxItem[]
  }
  visit: { id: number; number: string }
  note: { id: number; signed: boolean }
  patient: ApiNotePatient
  checks: ApiRxChecks
  current_medicine_ids: number[]
  can: { edit: boolean; send: boolean }
  sign: { pin_required: boolean }
}

/** A restricted file seen by someone outside its care team with no grant: the patient's name only. */
export type ApiRxRestricted = { restricted: true; patient: { id: number; name_en: string; name_ar: string; restricted: "vip" } }
export type ApiRx = ApiRxOpen | ApiRxRestricted

export type ApiRxLineInput = { medicine_id: number; dose: ApiRxDose; frequency: ApiRxFrequency; days: number; qty: number }
export type ApiRxSaveBody = { items?: ApiRxLineInput[]; pharmacist_note?: string | null; acknowledged?: string[]; lang?: "en" | "ar" }
export type ApiRxStatusAnswer = { no: string; status: ApiRxStatus; sent_at: string | null; dispensed_at: string | null }

const base = (no: string) => `/api/records/prescriptions/${encodeURIComponent(no)}`

/** Opens the prescription of a visit (by its number); without `no` the doctor's open draft, or a new one. */
export const getPrescription = (visit: string, no: string | null, signal?: AbortSignal) =>
  api.get<{ data: ApiRx }>("/api/records/prescriptions", { query: { visit, no: no ?? undefined }, signal })

/** The page's copy answers; `advice_added` says whether the acknowledged interactions' advice went onto the unsigned note. */
export const savePrescription = (no: string, body: ApiRxSaveBody) => api.put<{ data: ApiRxOpen; meta?: { advice_added: boolean } }>(base(no), body)

export const checkPrescription = (no: string, medicineIds: number[], signal?: AbortSignal) =>
  api.post<{ data: ApiRxChecks }>(`${base(no)}/checks`, { medicine_ids: medicineIds }, { signal })

export const sendPrescription = (no: string, body: { pin?: string }) => api.post<{ data: ApiRxOpen }>(`${base(no)}/send`, body)

export const getPrescriptionStatus = (no: string, signal?: AbortSignal) => api.get<{ data: ApiRxStatusAnswer }>(`${base(no)}/status`, { signal })

/** The drug search (generic or brand name, English or Arabic): at most 20, by generic name. */
export const searchDrugs = (q: string, signal?: AbortSignal) => api.get<{ data: ApiRxMedicine[] }>("/api/lookups/drugs", { query: { q }, signal })
