import { api } from "./client.ts"

/** Patients > Edit a patient file (PAT-04): shapes and calls of GET /api/patients/{id}/edit and PUT /api/patients/{id} (docs/api/patient-edit.md in the API repo). */

export type ApiPatientEdit = {
  id: number
  mrn: string
  /** The version the form was opened at; sent back on save so a file changed in between is refused. */
  version: number
  name_en: string
  name_ar: string
  gender: "male" | "female"
  birth_date: string | null
  birth_hijri: string | null
  birth_estimated: boolean
  nationality: string | null
  classification: string
  mobile: string
  whatsapp: string | null
  email: string | null
  language: string
  sms_opt_in: boolean
  whatsapp_opt_in: boolean
  id_type: string | null
  id_number: string | null
  city: string | null
  district: string | null
  street: string | null
  postal_code: string | null
  payment_type: "insurance" | "self_pay"
  insurance: { insurer: string; class: string; policy_no: string; expiry: string | null } | null
  guardian: { name: string | null; relation: string | null; mobile: string | null; id_number: string | null } | null
  blood_type: string | null
  clinic: string | null
  allergies: string[]
  conditions: string[]
  notes: string | null
  completeness: { complete: number; total: number; missing: string[] }
  duplicate_of: { id: number; mrn: string; name_en: string; name_ar: string } | null
  updated: { at: string | null; by: string | null }
}

/** The body of PUT /api/patients/{id}. The branch, the file number and the consent are not part of this page. */
export type UpdatePatientInput = {
  version: number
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
  payment_type: "insurance" | "self_pay"
  insurance?: { insurer: string; class: string; policy_no: string; expiry: string }
  guardian?: { name: string; relation: string; mobile: string; id_number?: string }
  blood_type?: string
  clinic?: string
  allergies: string[]
  conditions: string[]
  notes?: string
  duplicate_overridden: boolean
}

export type ApiPatientSaved = { id: number; version: number; changed: string[]; tags: string[] }

export const getPatientEdit = (id: string, signal?: AbortSignal) => api.get<{ data: ApiPatientEdit }>(`/api/patients/${id}/edit`, { signal })

export const updatePatient = (id: string, body: UpdatePatientInput) => api.put<{ data: ApiPatientSaved }>(`/api/patients/${id}`, body)
