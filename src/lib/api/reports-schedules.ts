import { api } from "./client.ts"

/** Reports > Schedules (REP-09): shapes and calls of /api/reports/schedules (docs/api/reports-schedules.md in the API repo). */
type Text = { en: string; ar: string }
export type ApiScheduleFrequency = "daily" | "weekly" | "monthly"
export type ApiScheduleStatus = "active" | "paused" | "failed"
/** Why the last send failed: an address bounced, nobody on the list may open the report, or the file could not be made. */
export type ApiScheduleFailure = "bounced" | "no_access" | "build_failed"

/** One row of the list. */
export type ApiReportScheduleRow = {
  id: number
  /** "report:12", "dash:operations" or "treasury:deposits". */
  target: string
  name: Text
  frequency: ApiScheduleFrequency
  /** Weekly: 0 = Sunday to 6; monthly: 1 to 28; daily: 0. */
  day: number
  /** Riyadh time, "08:00". */
  time: string
  format: "pdf" | "xlsx"
  /** Active accounts it goes to. */
  people: number
  status: ApiScheduleStatus
  failure: ApiScheduleFailure | null
  /** UTC; null while paused. */
  next_send_at: string | null
}

export type ApiSchedulePerson = { id: number; name: string; initials: string; role: Text | null }
export type ApiScheduleRecipient = ApiSchedulePerson & { bounced: boolean }

/** What the dialog opens with. */
export type ApiScheduleDetail = Omit<ApiReportScheduleRow, "name" | "people"> & { skip_unchanged: boolean; bounced_email: string | null; recipients: ApiScheduleRecipient[] }

export type ApiScheduleInput = {
  frequency: ApiScheduleFrequency
  day: number
  time: string
  format: "pdf" | "xlsx"
  skip_unchanged: boolean
  /** User ids of the group's staff (D205). */
  recipients: number[]
}

export type ApiReportSchedulesPage = { data: ApiReportScheduleRow[]; meta: { page: number; per_page: number; last_page: number; total: number } }

export const listReportSchedules = (page: number, signal?: AbortSignal) => api.get<ApiReportSchedulesPage>("/api/reports/schedules", { query: { page }, signal })
/** The schedule of one report or dashboard; null when it has none. */
export const getTargetSchedule = (target: string, signal?: AbortSignal) => api.get<{ data: ApiScheduleDetail | null }>("/api/reports/schedules/target", { query: { target }, signal })
/** The newest reports without a schedule, for New schedule, then the treasury reports that have none (their `id` is null). */
export const getReportsToSchedule = (signal?: AbortSignal) => api.get<{ data: { id: number | null; target: string; name: Text }[]; meta: { total: number } }>("/api/reports/schedules/available-reports", { signal })
export const searchScheduleRecipients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiSchedulePerson[] }>("/api/reports/recipients", { query: { q }, signal })
export const createReportSchedule = (target: string, input: ApiScheduleInput) => api.post<{ data: ApiScheduleDetail }>("/api/reports/schedules", { target, ...input })
export const updateReportSchedule = (id: number, input: ApiScheduleInput) => api.put<{ data: ApiScheduleDetail }>(`/api/reports/schedules/${id}`, input)
/** Queues the send; the files are made in the background. */
export const sendReportScheduleNow = (id: number) => api.post<{ data: { run: number; status: string; people: number } }>(`/api/reports/schedules/${id}/send-now`)
