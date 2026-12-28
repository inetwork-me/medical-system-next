import { api } from "./client.ts"
import type { ApiPhysioCallHow, ApiPhysioMeasureSide, ApiPhysioPlanFrame } from "./physio-plan.ts"
import type { ApiPhysioName, ApiPhysioSessionStatus } from "./physio-today.ts"
import type { ApiAddendumReason } from "./records-note.ts"

/** Physiotherapy > Plan of care > Session notes (PHY-08): shapes and calls of docs/api/physiotherapy-plan-notes.md in the API repo. */

export type ApiPhysioNoteState = "none" | "draft" | "submitted" | "signed"
export type ApiPhysioNoteChange = "better" | "worse" | null

export type ApiPhysioNoteRow = {
  no: string
  n: number
  status: ApiPhysioSessionStatus
  start_at: string
  therapist: ApiPhysioName
  /** Null: not signed, for who writes no notes. */
  note: ApiPhysioNoteState | null
  signed_at: string | null
  addenda: number
}
export type ApiPhysioNoteList = { data: ApiPhysioNoteRow[]; meta: { page: number; per_page: number; total: number; last_page: number } }

export type ApiPhysioNoteText = {
  subjective: string
  objective: string
  treatment: string
  assessment: string
  plan: string
  subjective_detail: string
  objective_detail: string
  treatment_detail: string
  plan_detail: string
}
type Filled = { subjective: string; objective: string; treatment: string }

export type ApiPhysioNotePage = {
  no: string
  n: number
  status: ApiPhysioSessionStatus
  start_at: string | null
  started_at: string | null
  ended_at: string | null
  room: string | null
  therapist: ApiPhysioName
  state: ApiPhysioNoteState | null
  /** Who writes a note that is not signed yet. */
  writer: ApiPhysioName | null
  /** 0 before the first save. */
  version: number
  /** Null when there is none, or when the user may not read it. */
  note: (ApiPhysioNoteText & { returned_note: string | null; signed_at: string | null; signed_by: ApiPhysioName | null }) | null
  addenda: { id: number; reason: ApiAddendumReason; text: string; at: string; by: ApiPhysioName | null }[]
  /** The last signed note of the plan. */
  last: (Filled & { n: number; plan: string }) | null
  changes: { subjective: ApiPhysioNoteChange; objective: ApiPhysioNoteChange }
  /** The measures of this session against the last one that has them. */
  compare: { n: number; items: (ApiPhysioName & { side: ApiPhysioMeasureSide | null; unit: string | null; delta: number })[] } | null
  /** The outline of the area, only without a last note. */
  template: { en: Filled; ar: Filled } | null
  pin_required: boolean
  can: { write: boolean; sign: boolean; send_back: boolean; addendum: boolean; flag: boolean }
}
export type ApiPhysioNoteInput = ApiPhysioNoteText & { version: number; template_key: string | null }

export type ApiPhysioFlagFinding = ApiPhysioName & { id: number; key: string; has_side: boolean; other: boolean }
export type ApiPhysioFlagOptions = { findings: ApiPhysioFlagFinding[]; doctors: (ApiPhysioName & { id: number; ext: string | null })[] }
/** No doctor is the one of the emergency department. */
export type ApiPhysioFlagCall = { doctor_id: number | null; how: ApiPhysioCallHow; time: string; read_back: true; instruction: string }
export type ApiPhysioFlagInput = { finding_id: number; side: ApiPhysioMeasureSide | null; other_text: string | null; found: string; call?: ApiPhysioFlagCall }

const planPath = (no: string) => `/api/physiotherapy/plans/${encodeURIComponent(no)}`
const sessionPath = (no: string) => `/api/physiotherapy/sessions/${encodeURIComponent(no)}`
type Page = { data: ApiPhysioNotePage }
type Frame = { data: ApiPhysioPlanFrame }

export const listPhysioNotes = (plan: string, page: number, signal?: AbortSignal) => api.get<ApiPhysioNoteList>(`${planPath(plan)}/notes`, { query: { page }, signal })
export const getPhysioNote = (session: string, signal?: AbortSignal) => api.get<Page>(`${sessionPath(session)}/note`, { signal })
export const savePhysioNote = (session: string, body: ApiPhysioNoteInput) => api.put<Page>(`${sessionPath(session)}/note`, body)
export const sendPhysioNote = (session: string, version: number) => api.post<Page>(`${sessionPath(session)}/note/submit`, { version, action: "send" })
export const returnPhysioNote = (session: string, version: number, text: string) => api.post<Page>(`${sessionPath(session)}/note/submit`, { version, action: "return", text })
export const signPhysioNote = (session: string, version: number, pin?: string) => api.post<Page>(`${sessionPath(session)}/note/sign`, { version, pin })
export const addPhysioAddendum = (session: string, body: { reason: ApiAddendumReason; text: string }) => api.post<Page>(`${sessionPath(session)}/note/addenda`, body)

export const getPhysioFlagOptions = (plan: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioFlagOptions }>("/api/physiotherapy/red-flag-options", { query: { plan }, signal })
export const reportPhysioRedFlag = (session: string, body: ApiPhysioFlagInput) => api.post<Frame>(`${sessionPath(session)}/red-flag`, body)
export const logPhysioFlagCall = (id: number, call: ApiPhysioFlagCall) => api.post<Frame>(`/api/physiotherapy/red-flags/${id}/calls`, call)
export const closePhysioRedFlag = (id: number, reason: string) => api.post<Frame>(`/api/physiotherapy/red-flags/${id}/close`, { reason })
