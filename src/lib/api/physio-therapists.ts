import { api } from "./client.ts"
import type { ApiPhysioPlanArea } from "./physio-plans.ts"
import type { ApiPhysioName, ApiPhysioSession } from "./physio-today.ts"

/** Physiotherapy > Therapists (PHY-06): shapes and calls of docs/api/physiotherapy-therapists.md in the API repo. */

export type ApiPhysioWaitingRow = ApiPhysioSession & {
  /** The week of the plan, from 1; null before its first day. */
  week: number | null
  /** Null without the clinical permission. */
  area: ApiPhysioPlanArea | null
  /** The last pain score of the plan, 0 to 10; null without one or without the clinical permission. */
  pain: number | null
  called_at: string | null
}

export type ApiPhysioTherapistStatus = "in_session" | "free" | "break" | "leave"
export type ApiPhysioTherapistRow = ApiPhysioName & {
  id: number
  /** The specialty in the staff list. */
  focus: ApiPhysioName | null
  /** Null outside the hours of today. */
  status: ApiPhysioTherapistStatus | null
  patient: ApiPhysioName | null
  started_at: string | null
  ends_at: string | null
}

export type ApiPhysioAttentionLine = {
  /** `paused` is a red flag for who may not see the reason. */
  kind: "missed" | "red_flag" | "paused" | "waiting"
  plan_no: string
  patient: ApiPhysioName
  /** The booked time of a missed session, the check-in of a waiting patient. */
  at: string | null
  told_doctor_at: string | null
  /** The row the new-time window needs; for a missed session only. */
  session: ApiPhysioSession | null
}

export type ApiPhysioTherapistBoard = {
  date: string
  /** `next`: the first of the whole waiting room whose plan is not paused; null without one. */
  waiting: { total: number; rows: ApiPhysioWaitingRow[]; next: ApiPhysioWaitingRow | null }
  therapists: ApiPhysioTherapistRow[]
  attention: { total: number; rows: ApiPhysioAttentionLine[] }
  tabs: { today: number; therapists: number; plans: number }
}

/** `waiting` and `attention`: how many lines are open. */
export type ApiPhysioTherapistQuery = { waiting: number; attention: number; refresh: boolean }
export type ApiPhysioCalled = { ticket: string | null; patient: ApiPhysioName; room: string | null }

export const getPhysioTherapists = (q: ApiPhysioTherapistQuery, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioTherapistBoard }>("/api/physiotherapy/therapists", { query: { waiting: q.waiting, attention: q.attention, refresh: q.refresh ? 1 : undefined }, signal })

/** Null when there is nobody left to call. */
export const callNextPhysioPatient = () => api.post<{ data: ApiPhysioCalled | null }>("/api/physiotherapy/queue/call-next", {})
