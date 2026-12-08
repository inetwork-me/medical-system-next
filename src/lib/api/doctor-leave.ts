import { api } from "./client.ts"
import type { AffectedDecisions, ApiWriteResult } from "./doctor-schedule.ts"

/** Doctors > Leave & cover (DOC-04): shapes and calls of /api/doctors/leaves (docs/api/doctor-leave.md in the API repo). */
export type ApiLeaveType = "annual" | "sick" | "conference" | "training" | "day_off"
/** What happens to the bookings inside a leave: `keep` is time off added from Appointments (APT-04), where the bookings stay unless a person moved them. */
export type ApiLeaveMove = "cover" | "spread" | "cancel" | "keep"
/** The colour of a cell of the "who is away" grid. */
export type ApiAwayKind = "leave" | "off" | "training"

type ApiLeaveName = { id: number; name_en: string; name_ar: string; initials: string }

/** One request waiting for approval. `balance_after` is null for every type but annual leave ("not counted"). */
export type ApiLeaveRequest = {
  id: number
  doctor: ApiLeaveName & { clinic: { id: number; name_en: string; name_ar: string } | null }
  type: ApiLeaveType
  from: string
  to: string
  days: number
  status: "pending" | "approved" | "declined"
  move: ApiLeaveMove
  cover: ApiLeaveName | null
  bookings_count: number
  balance_after: number | null
  /** Days of the request on which the cover doctor is on approved leave. */
  cover_busy_days: number
  text_patients: boolean
  note: string | null
}

export type LeaveRequestPage = { data: ApiLeaveRequest[]; meta: { page: number; per_page: number; total: number; last_page: number } }

/** Approved leave that touches the week. */
export type ApiAwayRow = { id: number; doctor: ApiLeaveName; type: ApiLeaveType; kind: ApiAwayKind; from: string; to: string }

/** What the Request leave dialog shows for one doctor and a range of days. */
export type ApiLeavePreview = { bookings_count: number; annual_days_left: number; working_days: number; candidates: ApiCoverCandidate[] }

/** How well a colleague of the clinic can cover the doctor's working days of the range, read from the slots engine. */
export type ApiCoverage = "all" | "some" | "on_leave" | "unavailable"
export type ApiCoverCandidate = ApiLeaveNameOnly & { coverage: ApiCoverage; days_covered: number; days_total: number; leave_days: number }
type ApiLeaveNameOnly = { id: number; name_en: string; name_ar: string; initials: string }

export type NewLeaveInput = {
  doctor_id: number
  type: ApiLeaveType
  from: string
  to: string
  move: ApiLeaveMove
  cover_doctor_id?: number
  text_patients: boolean
}

export const listPendingLeaves = (perPage: number, signal?: AbortSignal) =>
  api.get<LeaveRequestPage>("/api/doctors/leaves", { query: { status: "pending", page: 1, per_page: perPage }, signal })

export const listAwayLeaves = (from: string, to: string, signal?: AbortSignal) =>
  api.get<{ data: ApiAwayRow[] }>("/api/doctors/leaves/away", { query: { from, to }, signal })

/** Leave saved approved answers 422 `affected_bookings` with the list until each booking inside it has a choice (D27, D57). */
export const createLeave = (input: NewLeaveInput, d: AffectedDecisions = {}) =>
  api.post<{ data: ApiLeaveRequest & ApiWriteResult }>("/api/doctors/leaves", { ...input, ...d })

export const approveLeave = (id: number, note: string, d: AffectedDecisions = {}) =>
  api.post<{ data: { id: number; status: "approved" } & ApiWriteResult }>(`/api/doctors/leaves/${id}/approve`, { note: note.trim() || undefined, ...d })

/** Decline a pending request; `undo` puts a declined one back to pending. */
export const declineLeave = (id: number, undo = false) => api.post<{ data: { id: number; status: "declined" | "pending" } }>(`/api/doctors/leaves/${id}/decline`, { undo })

export const getLeavePreview = (doctorId: number, from: string, to: string, signal?: AbortSignal) =>
  api.get<{ data: ApiLeavePreview }>(`/api/doctors/${doctorId}/cover-candidates`, { query: { from, to }, signal })

/** The Leave card of a doctor's page: this year's annual balance and the leave that has not ended (approved or waiting). */
export type ApiLeaveCard = {
  year: number
  total: number
  used: number
  left: number
  /** Whether the signed-in user may request leave for this doctor. */
  can_request: boolean
  upcoming: {
    id: number
    type: ApiLeaveType
    status: "approved" | "pending"
    from: string
    to: string
    days: number
    cover: { id: number; name_en: string; name_ar: string } | null
    place: string | null
  }[]
}

export const getLeaveCard = (doctorId: number, signal?: AbortSignal) => api.get<{ data: ApiLeaveCard }>(`/api/doctors/${doctorId}/leave-card`, { signal })
