import { api } from "./client.ts"
import type { ApiPhysioPlanArea } from "./physio-plans.ts"
import type { ApiPhysioCareType, ApiPhysioFreeDay, ApiPhysioName, ApiPhysioSession, ApiPhysioSessionStatus } from "./physio-today.ts"

/** Physiotherapy > Plan of care (PHY-07): shapes and calls of docs/api/physiotherapy-plan.md in the API repo. */

export type ApiPhysioCallHow = "phone" | "in_person" | "secure_message"
export type ApiPhysioMeasureSide = "left" | "right"

export type ApiPhysioPlanFlag = {
  id: number
  finding: ApiPhysioName & { key: string }
  side: ApiPhysioMeasureSide | null
  other_text: string | null
  found_at: string
  calls: number
  /** The last call; no doctor is the one of the emergency department. */
  call: { doctor: ApiPhysioName | null; at: string; how: ApiPhysioCallHow; instruction: string } | null
}

export type ApiPhysioPlanClinical = {
  care_type: ApiPhysioCareType
  area: ApiPhysioPlanArea
  is_sport: boolean
  report_due: boolean
  report_done: boolean
  pause_note: string | null
  referral: {
    diagnosis: ApiPhysioName & { code: string }
    surgery: string | null
    surgery_date: string | null
    medicines: ApiPhysioName[]
    allergies: string[]
    no_known_allergies: boolean
    note: string | null
  }
  previous: { no: string; starts_on: string; sessions_used: number; status: ApiPhysioPlanStatus; diagnosis: ApiPhysioName }[]
  /** The open red flags, the earliest first. */
  red_flags: ApiPhysioPlanFlag[]
  /** Who can clear a red flag: the referring doctor first. Only for who may clear it. */
  doctors: (ApiPhysioName & { id: number; ext: string | null })[]
}

export type ApiPhysioPlanStatus = "active" | "paused" | "completed" | "discharged"

/** `soon`: a booking of today or the next 7 days. */
export type ApiPhysioPlanSession = { no: string; n: number; status: ApiPhysioSessionStatus; start_at: string; therapist: ApiPhysioName; soon: boolean }

/** What the five tabs of a plan share. */
export type ApiPhysioPlanFrame = {
  no: string
  patient: ApiPhysioName & { id: number; mrn: string; initials: string; sex: "male" | "female"; age_months: number | null }
  /** Null for a patient who pays. */
  payer: (ApiPhysioName & { key: string }) | null
  approved: number | null
  doctor: ApiPhysioName | null
  clinic: ApiPhysioName | null
  therapist: ApiPhysioName | null
  status: ApiPhysioPlanStatus
  paused_by_flag: boolean
  /** Every planned session is used; the plan waits for its discharge. */
  complete: boolean
  sessions_used: number
  sessions_planned: number
  /** The day the plan was created, Saudi time. */
  created_on: string
  starts_on: string
  ends_on: string
  next_session_at: string | null
  discharged_at: string | null
  sessions: ApiPhysioPlanSession[]
  /** The session of today, or the one that runs. */
  current: ApiPhysioSession | null
  /** A protected file that the user has no access to now. */
  restricted: boolean
  /** `call`: log a call for a red flag; `close`: close one that was logged by mistake. */
  can: { manage: boolean; clear: boolean; book: boolean; measure: boolean; clinical: boolean; call: boolean; close: boolean }
  /** Null without the clinical permission and for a protected file. */
  clinical: ApiPhysioPlanClinical | null
}

export type ApiPhysioMeasureGroup = "rom" | "strength" | "function"
export type ApiPhysioMeasureRow = ApiPhysioName & {
  type_id: number
  side: ApiPhysioMeasureSide | null
  unit: string | null
  result: { id: number; value: number; measured_at: string }
  start: number
  goal: number | null
  /** Null for one result without a goal. */
  trend: "on" | "improving" | "below" | "above" | null
}
export type ApiPhysioMeasures = {
  /** Who, when, with what and in which session: of the latest result of the group. */
  groups: { group: ApiPhysioMeasureGroup; measured_at: string; tool: ApiPhysioName | null; by: ApiPhysioName | null; session: number | null; rows: ApiPhysioMeasureRow[] }[]
  /** Tests of an athlete that have no result yet. */
  planned: (ApiPhysioName & { type_id: number })[]
}
export type ApiPhysioMeasureType = ApiPhysioName & {
  id: number
  key: string
  group: ApiPhysioMeasureGroup
  unit: string | null
  tool_en: string | null
  tool_ar: string | null
  min: number
  max: number
  better: "higher" | "lower"
  has_side: boolean
  areas: ApiPhysioPlanArea[]
}
export type ApiPhysioMeasureInput = { type_id: number; side: ApiPhysioMeasureSide | null; value: number; goal: number | null; date: string; time: string; tool: string | null }

/** `times`: one for every session that is left, without a date when no time is free; `over`: more than the insurer approved. */
export type ApiPhysioNextTimes = { paused: boolean; left: number; therapist: ApiPhysioName | null; times: { date: string | null; start: string | null; over: boolean }[]; days: ApiPhysioFreeDay[] }

export type ApiPhysioPauseAction = "keep" | "move" | "cancel"
export type ApiPhysioPauseInput = { reason: string; bookings: { n: number; action: ApiPhysioPauseAction; date?: string; start?: string }[] }
export type ApiPhysioClearInput = { flag_ids: number[]; doctor_id: number | null; date: string; time: string; instruction: string }
export type ApiPhysioDischargeReason = "goals" | "home" | "stopped" | "back"
export type ApiPhysioDischargeInput = { reason: ApiPhysioDischargeReason; summary: string; bookings: number[] }

const planPath = (no: string) => `/api/physiotherapy/plans/${encodeURIComponent(no)}`
type Frame = { data: ApiPhysioPlanFrame }

export const getPhysioPlan = (no: string, signal?: AbortSignal) => api.get<Frame>(planPath(no), { signal })
export const getPhysioMeasures = (no: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioMeasures }>(`${planPath(no)}/measures`, { signal })
export const getPhysioMeasureTypes = () => api.get<{ data: ApiPhysioMeasureType[] }>("/api/physiotherapy/measure-types")
export const addPhysioMeasure = (no: string, body: ApiPhysioMeasureInput) => api.post<{ data: ApiPhysioMeasures }>(`${planPath(no)}/measures`, body)
export const voidPhysioMeasure = (id: number, reason: string) => api.post<{ data: ApiPhysioMeasures }>(`/api/physiotherapy/measures/${id}/void`, { reason })
export const getPhysioNextTimes = (no: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioNextTimes }>(`${planPath(no)}/next-times`, { signal })
export const bookPhysioSessions = (no: string, times: { date: string; start: string }[]) => api.post<Frame & { booked: number }>(`${planPath(no)}/book`, { times })
export const pausePhysioPlan = (no: string, body: ApiPhysioPauseInput) => api.post<Frame>(`${planPath(no)}/pause`, body)
export const resumePhysioPlan = (no: string) => api.post<Frame>(`${planPath(no)}/resume`, {})
export const clearPhysioRedFlag = (no: string, body: ApiPhysioClearInput) => api.post<Frame>(`${planPath(no)}/red-flag/clear`, body)
export const dischargePhysioPlan = (no: string, body: ApiPhysioDischargeInput) => api.post<Frame & { doctor_told: boolean }>(`${planPath(no)}/discharge`, body)
