import { api } from "./client.ts"

/** Patients > Register a patient (PAT-02): shapes and calls of /api/lookups/patients, /api/patients/duplicates and POST /api/patients. */

type Named = { key: string; name_en: string; name_ar: string }

/** The lists of the form in one answer; `patients_total` is the "checked against" figure of the summary. */
export type ApiPatientLists = {
  nationalities: Named[]
  cities: (Named & { region: string })[]
  insurers: Named[]
  insurance_classes: Named[]
  patients_total: number
}

/** A file that looks like the one being registered (national ID or iqama, or the same mobile and birth date). */
export type ApiPatientMatch = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  matched_on: "national_id" | "mobile"
  last_visit_at: string | null
  branch: { id: number; name_en: string; name_ar: string } | null
}

/** The body of POST /api/patients. The branch is the session's and the file number the server's: neither is sent. */
export type NewPatientInput = {
  name_en: string
  name_ar: string
  gender: "male" | "female"
  birth_date: string
  birth_hijri?: string
  birth_estimated: boolean
  nationality: string
  classification: string
  id_type: string
  id_number: string
  mobile: string
  whatsapp?: string
  email?: string
  language: string
  city: string
  district: string
  street: string
  postal_code?: string
  sms_opt_in: boolean
  whatsapp_opt_in: boolean
  welcome_sms: boolean
  payment_type: "insurance" | "self_pay"
  insurance?: { insurer: string; class: string; policy_no: string; expiry: string }
  blood_type?: string
  no_known_allergies: boolean
  allergies: string[]
  emergency?: { name?: string; mobile?: string }
  guardian?: { name: string; relation: string; mobile: string; id_number?: string }
  consent: boolean
  duplicate_overridden: boolean
}

/** The saved patient: the file number the Done screen shows. */
export type ApiPatientCreated = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  branch_id: number
  classification: string
  welcome_sms: boolean
  tags: string[]
  registered_at: string | null
}

export const getPatientLists = (signal?: AbortSignal) => api.get<{ data: ApiPatientLists }>("/api/lookups/patients", { signal })

export const checkPatientDuplicates = (q: { nationalId?: string; mobile?: string; birthDate?: string }, signal?: AbortSignal) =>
  api.get<{ data: ApiPatientMatch[] }>("/api/patients/duplicates", {
    query: { national_id: q.nationalId || undefined, mobile: q.mobile || undefined, birth_date: q.birthDate || undefined },
    signal,
  })

/** Booleans go as 1 and 0 and nested names as `insurance[insurer]` when the card file is attached (a form, not JSON). */
function toForm(body: NewPatientInput, card: File): FormData {
  const f = new FormData()
  const add = (key: string, v: unknown) => {
    if (v === undefined || v === null) return
    if (Array.isArray(v)) v.forEach((x, i) => add(`${key}[${i}]`, x))
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) add(`${key}[${k}]`, x)
    else f.append(key, typeof v === "boolean" ? (v ? "1" : "0") : String(v))
  }
  for (const [k, v] of Object.entries(body)) add(k, v)
  f.append("insurance_card", card)
  return f
}

export const createPatient = (body: NewPatientInput, card?: File | null) =>
  api.post<{ data: ApiPatientCreated }>("/api/patients", card ? toForm(body, card) : body)
