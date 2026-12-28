import { api } from "./client.ts"
import type { ApiPhysioEquipment } from "./physio-exercises.ts"

/** Physiotherapy > Today (PHY-04): shapes and calls of docs/api/physiotherapy-today.md in the API repo. */

export type ApiPhysioSessionStatus = "upcoming" | "checked_in" | "in_session" | "note_to_write" | "done" | "missed" | "cancelled"
export type ApiPhysioSessionFilter = "all" | "checked_in" | "notes" | "missed" | "done"
export type ApiPhysioCareType = "after_surgery" | "clinic" | "pediatric"
export type ApiPhysioMissReason = "forgot" | "pain" | "transport" | "work" | "insurance"
export type ApiPhysioName = { name_en: string; name_ar: string }

export type ApiPhysioTodaySummary = {
  date: string
  sessions: number
  /** Against the same weekday of last week; null when that day had none. */
  change_pct: number | null
  counts: Record<ApiPhysioSessionFilter, number>
  /** Null without the clinical permission. */
  post_op: number | null
  longest_wait_min: number | null
  notes_late: number
  plans_ending: number
  reports_due: number | null
  tabs: { today: number; therapists: number; plans: number }
}

export type ApiPhysioSession = {
  /** The plan number and the session: PT-0001-03. */
  no: string
  n: number
  of: number
  plan: { no: string; care_type: ApiPhysioCareType | null }
  alert: "red_flag" | "paused" | "report_due" | null
  patient: ApiPhysioName & { id: number; mrn: string; initials: string; sex: "male" | "female"; age_months: number | null }
  program: ApiPhysioName[]
  therapist: (ApiPhysioName & { id: number }) | null
  status: ApiPhysioSessionStatus
  ticket: string | null
  room: string | null
  start_at: string | null
  arrived_at: string | null
  started_at: string | null
  ended_at: string | null
  /** The note waits for the signature of a senior therapist. */
  sent_to_sign: boolean
}

export type ApiPhysioSessionPage = { data: ApiPhysioSession[]; meta: { total: number; page: number; per_page: number; last_page: number } }
export type ApiPhysioSessionQuery = { status: ApiPhysioSessionFilter; search: string; page: number; perPage: number; refresh?: boolean }

/** `payer` is null for a patient who pays; `short`: the next session is one more than approved. */
export type ApiPhysioApprovalState = { payer: (ApiPhysioName & { key: string }) | null; approved: number; used: number; planned: number; short: boolean }
export type ApiPhysioApproval = { id: number; number: string; sessions: number; valid_until: string }
/** `approvals`: the open ones, only for who may enter them. */
export type ApiPhysioApprovalCheck = { approval: ApiPhysioApprovalState; approvals: ApiPhysioApproval[] }
export type ApiPhysioCheckIn = { data: ApiPhysioSession; check: ApiPhysioApprovalCheck & { needs: ApiPhysioEquipment[] } }
export type ApiPhysioApprovalInput = { number: string; sessions: number; valid_until: string } | { end_id: number; reason: string }

export type ApiPhysioFreeDay = { date: string; times: string[] }
/** `paused`: the plan is paused, so no session is booked and there are no days. */
export type ApiPhysioFreeTimes = { paused: boolean; therapist: (ApiPhysioName & { id: number }) | null; days: ApiPhysioFreeDay[] }
export type ApiPhysioMissedInput = { reason: ApiPhysioMissReason; tell_doctor: boolean; slot?: { date: string; start: string }; agreed?: true }

export type ApiPhysioStartExercise = ApiPhysioName & { id: number; code: string; sets: number | null; reps: number | null }
export type ApiPhysioStartOptions = {
  exercises: ApiPhysioStartExercise[]
  /** The once-only treatments no session gave yet. */
  treatments: (ApiPhysioName & { id: number })[]
  therapists: (ApiPhysioName & { id: number })[]
  /** The signed-in therapist first, then the one of the session. */
  therapist_id: number | null
  /** Therapists with another patient now. */
  busy: number[]
  paused: boolean
  approval: ApiPhysioApprovalState
}
export type ApiPhysioStartInput = {
  identifiers: true
  therapist_id: number
  time: string
  pain_before: number
  exercises: number[]
  treatments: number[]
  double_reason?: string
}

const sessionPath = (no: string) => `/api/physiotherapy/sessions/${encodeURIComponent(no)}`
const listQuery = (q: { status: ApiPhysioSessionFilter; search: string }) => ({ status: q.status === "all" ? undefined : q.status, search: q.search.trim() || undefined })

export const getPhysioTodaySummary = (refresh: boolean, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioTodaySummary }>("/api/physiotherapy/today/summary", { query: { refresh: refresh ? 1 : undefined }, signal })

export const listPhysioSessions = (q: ApiPhysioSessionQuery, signal?: AbortSignal) =>
  api.get<ApiPhysioSessionPage>("/api/physiotherapy/sessions", { query: { ...listQuery(q), page: q.page, per_page: q.perPage, refresh: q.refresh ? 1 : undefined }, signal })

export const exportPhysioSessions = (q: { status: ApiPhysioSessionFilter; search: string; locale: "en" | "ar" }) =>
  api.blob("/api/physiotherapy/sessions/export", { query: { ...listQuery(q), locale: q.locale } })

export const findPhysioCheckIn = (mrn: string) => api.get<ApiPhysioCheckIn>("/api/physiotherapy/check-in", { query: { mrn } })

export const checkInPhysioSession = (no: string) => api.post<{ data: ApiPhysioSession; already: boolean }>(`${sessionPath(no)}/check-in`, {})

export const savePhysioApproval = (planNo: string, body: ApiPhysioApprovalInput) =>
  api.post<{ data: ApiPhysioApprovalCheck }>(`/api/physiotherapy/plans/${encodeURIComponent(planNo)}/approvals`, body)

export const getPhysioFreeTimes = (no: string, signal?: AbortSignal) => api.get<{ data: ApiPhysioFreeTimes }>(`${sessionPath(no)}/free-times`, { signal })

export const missPhysioSession = (no: string, body: ApiPhysioMissedInput) =>
  api.post<{ data: ApiPhysioSession; doctor_told: ApiPhysioName | null; rebooked: boolean }>(`${sessionPath(no)}/missed`, body)

export const rebookPhysioSession = (no: string, body: { date: string; start: string; agreed: true }) => api.post<{ data: ApiPhysioSession }>(`${sessionPath(no)}/rebook`, body)

export const getPhysioStartOptions = (no: string, signal?: AbortSignal) =>
  api.get<{ data: ApiPhysioSession; options: ApiPhysioStartOptions }>(`${sessionPath(no)}/start-options`, { signal })

export const startPhysioSession = (no: string, body: ApiPhysioStartInput) => api.post<{ data: ApiPhysioSession; report_due: boolean }>(`${sessionPath(no)}/start`, body)

export const endPhysioSession = (no: string, body: { time: string; pain_after: number }) => api.post<{ data: ApiPhysioSession }>(`${sessionPath(no)}/end`, body)
