import { api } from "./client.ts"
import type { ApiRequestPatient } from "./records-requests.ts"

/** Records > Visit notes (REC-06): shapes and calls of the list, the patient lookup and starting a draft note (docs/api/records-notes.md in the API repo). */

export type ApiNoteFilter = "mine" | "drafts" | "overdue" | "signed" | "all"
export const NOTE_FILTERS: ApiNoteFilter[] = ["mine", "drafts", "overdue", "signed", "all"]

export type ApiNoteStatus = "draft" | "overdue" | "signed" | "addendum"
export type ApiNoteKind = "follow_up" | "new_patient" | "echo_review" | "home_visit"
/** A row can also be the note of a physiotherapy session, which is written on its plan of care. */
export type ApiNoteRowKind = ApiNoteKind | "physio_session"

export type ApiNoteRow = {
  id: number
  visit_number: string | null
  /** A UTC instant; `day` and `time` are the Asia/Riyadh day and clock. */
  created_at: string
  day: string
  time: string
  status: ApiNoteStatus
  kind: ApiNoteRowKind
  main_dx_code: string | null
  mine: boolean
  patient: { id: number; mrn: string; name_en: string; name_ar: string; restricted: "vip" | null } | null
  clinic: { id: number; name_en: string; name_ar: string } | null
  author: { id: number; name_en: string; name_ar: string } | null
  /** Where the note of a physiotherapy session opens; null for every other note. */
  physio: { plan: string; session: string } | null
}

/** The numbers on the filters: they follow the signed-in user and the branch, not the search. `mine` is my unsigned notes and those started today. */
export type ApiNoteCounts = { mine: number; drafts: number; overdue: number; signed: number; all: number }

export type ApiNoteList = {
  data: ApiNoteRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiNoteCounts }
}

export type ApiNoteQuery = { filter: ApiNoteFilter; q: string }

export const listVisitNotes = (view: ApiNoteQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiNoteList>("/api/records/notes", { query: { filter: view.filter, q: view.q || undefined, page, per_page: perPage }, signal })

/** The patient combobox of New visit note: at most 8 matches of the whole group. */
export const searchNotePatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiRequestPatient[] }>("/api/records/patients/lookup", { query: { q }, signal })

/** The draft goes on the patient's open visit of today; `walk_in` is true when the server had to open a visit for it (D122). */
export const createVisitNote = (body: { patient_id: number; kind: Exclude<ApiNoteKind, "home_visit"> }) =>
  api.post<{ data: ApiNoteRow; meta: { counts: ApiNoteCounts; walk_in: boolean } }>("/api/records/notes", body)
