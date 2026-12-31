import { api } from "./client.ts"

/** Records > Visit note (REC-07): shapes and calls of one note, its draft, diagnoses, signature and addenda (docs/api/records-note.md in the API repo). */

export type ApiNoteFollowUp = "none" | "w1" | "w2" | "w4" | "w4r" | "m3" | "as_needed"
export const NOTE_FOLLOW_UPS: ApiNoteFollowUp[] = ["none", "w1", "w2", "w4", "w4r", "m3", "as_needed"]
export type ApiNoteOutcome = "home" | "admitted" | "referred" | "er"
export const NOTE_OUTCOMES: ApiNoteOutcome[] = ["home", "admitted", "referred", "er"]
export type ApiDiagnosisType = "main" | "secondary" | "suspected"
export type ApiAddendumReason = "lateResult" | "correction" | "moreInfo" | "patientCall"
export const ADDENDUM_REASONS: ApiAddendumReason[] = ["lateResult", "correction", "moreInfo", "patientCall"]

type Person = { id: number; name_en: string; name_ar: string }
type Named = { name_en: string; name_ar: string }

export type ApiNoteVitals = {
  bp_systolic: number | null
  bp_diastolic: number | null
  pulse: number | null
  temp_c: number | null
  spo2: number | null
  weight_kg: number | null
  bmi: number | null
  taken_at: string
  by: Named | null
}

export type ApiNoteDiagnosis = { code: string; type: ApiDiagnosisType; name_en: string; name_ar: string }
export type ApiNoteOrder = { id: number; kind: "lab" | "imaging"; no: string; status: "done" | "in_lab" | "booked"; tests: { name_en: string | null; name_ar: string | null }[] }
export type ApiNoteRxStatus = "draft" | "sent" | "dispensed" | "expired"
export type ApiNotePrescription = {
  id: number
  no: string | null
  status: ApiNoteRxStatus
  items: { id: number; dose: string; frequency: string; days: number; is_new: boolean; medicine: { name_en: string | null; name_ar: string | null; form: string | null } }[]
}
export type ApiNoteAddendum = { id: number; at: string; reason: ApiAddendumReason; text: string; by: Person | null }
export type ApiNoteProblem = { id: number; code: string; name_en: string; name_ar: string; since: string }
export type ApiNoteMedicine = { medicine: { id: number; name_en: string | null; name_ar: string | null; form: string | null }; dose: string; frequency: string; days: number }
export type ApiNotePastVisit = { id: number; on: string; clinic: Named | null; diagnosis: { code: string; name_en: string; name_ar: string } | null }

export type ApiNotePatient = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  gender: string
  age: number | null
  restricted: "vip" | null
  insurance: { insurer_en: string; insurer_ar: string; class_en: string | null; class_ar: string | null } | null
  allergies: string[]
  no_known_allergies: boolean
  last_visit_on: string | null
}

/** A restricted file seen by someone outside its care team with no grant: the patient's name only (open it with break the glass). */
export type ApiNoteRestricted = { id: number; restricted: true; patient: { id: number; name_en: string; name_ar: string; restricted: "vip" } }

export type ApiNoteOpen = {
  id: number
  restricted: false
  status: "draft" | "overdue" | "signed" | "addendum"
  kind: "follow_up" | "new_patient" | "echo_review" | "home_visit"
  created_at: string
  signed_at: string | null
  signed_by: Person | null
  visit: { id: number; number: string } | null
  clinic: Named & { id: number } | null
  author: Person | null
  subjective: string | null
  objective: string | null
  follow_up: ApiNoteFollowUp | null
  outcome: ApiNoteOutcome | null
  advice: string | null
  can: { edit: boolean; sign: boolean; addendum: boolean }
  sign: { pin_required: boolean }
  patient: ApiNotePatient
  vitals: ApiNoteVitals | null
  diagnoses: ApiNoteDiagnosis[]
  orders: ApiNoteOrder[]
  prescription: ApiNotePrescription | null
  addenda: ApiNoteAddendum[]
  problems: ApiNoteProblem[]
  medicines_before: ApiNoteMedicine[]
  past_visits: ApiNotePastVisit[]
}

export type ApiNote = ApiNoteOpen | ApiNoteRestricted

export type ApiIcd10 = { code: string; name_en: string; name_ar: string; unspecified: boolean }

export type NoteDraftInput = { subjective?: string | null; objective?: string | null; advice?: string | null; follow_up?: ApiNoteFollowUp | null; outcome?: ApiNoteOutcome | null }

export const getVisitNote = (id: number, signal?: AbortSignal) => api.get<{ data: ApiNote }>(`/api/records/notes/${id}`, { signal })

/** Only the fields that changed are sent. */
export const saveNoteDraft = (id: number, body: NoteDraftInput) =>
  api.put<{ data: { id: number; status: ApiNoteOpen["status"]; changed: string[]; updated_at: string } }>(`/api/records/notes/${id}`, body)

export const searchIcd10 = (q: string, signal?: AbortSignal) => api.get<{ data: ApiIcd10[] }>("/api/lookups/icd10", { query: { q }, signal })

export const addNoteDiagnosis = (id: number, body: { code: string; type: ApiDiagnosisType; add_to_problems: boolean }) =>
  api.post<{ data: ApiNoteOpen }>(`/api/records/notes/${id}/diagnoses`, body)

export const removeNoteDiagnosis = (id: number, code: string) => api.delete<{ data: ApiNoteOpen }>(`/api/records/notes/${id}/diagnoses/${encodeURIComponent(code)}`)

export const signVisitNote = (id: number, body: { reviewed: boolean; pin?: string }) => api.post<{ data: ApiNoteOpen }>(`/api/records/notes/${id}/sign`, body)

export const addNoteAddendum = (id: number, body: { reason: ApiAddendumReason; text: string }) => api.post<{ data: ApiNoteOpen }>(`/api/records/notes/${id}/addenda`, body)
