import { api } from "./client.ts"
import type { ApiReportAreaId, ApiReportSchedule, ApiReportsFilters } from "./reports.ts"
import type { ApiScheduleRecipient } from "./reports-schedules.ts"

/** Reports > Library > one saved report (REP-07): shapes and calls of /api/reports/saved (docs/api/reports-saved.md in the API repo). */
export type ApiSavedText = { en: string; ar: string }
export type ApiSavedGroupBy = "clinic" | "doctor" | "insurer" | "hour" | "test" | "user" | "month"
export type ApiSavedDrill = "appointmentsNoShows" | "claims" | "completion" | "none"
export type ApiShareRole = "director" | "reception" | "finance" | "doctor"
export type ApiShareAccess = "view" | "edit"

export type ApiSavedRow = {
  key: string
  label: ApiSavedText
  now: number
  /** Null when the comparison is off or the period before starts before the months the summary covers. */
  before: number | null
  /** Booked and no-shows, with the no-show rate only. */
  base?: number
  count?: number
}

export type ApiSavedShare = {
  kind: "role" | "person"
  /** A role name (one of the four groups) or a user id as text. */
  target: string
  access: ApiShareAccess
  name: ApiSavedText
  initials: string | null
  role: ApiSavedText | null
  /** For a role: how many people of the branch it lets open the report. */
  people: number | null
}

export type ApiSavedReportPage = {
  report: {
    id: number
    name: ApiSavedText
    description: ApiSavedText
    area: ApiReportAreaId
    source: string
    measure: string
    group_by: ApiSavedGroupBy
    visibility: "me" | "team" | "everyone"
    owner: { id: number; name: string; initials: string; role: ApiSavedText | null } | null
    last_run_at: string | null
    drill: ApiSavedDrill
    /** No screen writes the owner's reason yet: always null. */
    cause: null
  }
  /** The filters the server ran with (a branch the user may not read is replaced by their own). */
  filters: ApiReportsFilters
  /** False for a measure or grouping that has no source yet: the page shows "Not available yet". */
  available: boolean
  period: {
    from: string
    to: string
    compare: boolean
    compare_from: string | null
    compare_to: string | null
    whole_month: boolean
  }
  rows: ApiSavedRow[]
  total: { now: number | null; before: number | null } | null
  /** No-show rate only: missed and booked visits; revenue missed has no source yet (null). */
  extra: { missed: number; booked: number; revenue_missed: number | null } | null
  biggest: { key: string; from: number; to: number } | null
  about: { refreshed_at: string | null; rhythm: "opened" | null }
  /** Time, format and recipients (REP-09) are null for a user who may not see the schedules. */
  schedule: (ApiReportSchedule & { time: string | null; format: "pdf" | "xlsx" | null; recipients: ApiScheduleRecipient[] | null }) | null
  shares: ApiSavedShare[]
  share_roles: Record<ApiShareRole, number>
  can: { edit: boolean; share: boolean; export: boolean; schedule: boolean }
}

export type ApiShareInput = { kind: "role" | "person"; target: string; access: ApiShareAccess }
export type ApiShareTarget = { id: number; name: string; initials: string; role: ApiSavedText | null }

const filterQuery = (f: ApiReportsFilters) => ({
  from: f.from,
  to: f.to,
  period: f.period,
  compare: f.compare ? 1 : 0,
  branch: f.branch,
  clinic: f.clinic,
  doctor: f.doctor,
  payer: f.payer,
})

/** Without filters the report opens with the ones it was saved with (REP-08); the answer says which. */
export const getSavedReport = (id: number, f: ApiReportsFilters | null, signal?: AbortSignal) =>
  api.get<{ data: ApiSavedReportPage }>(`/api/reports/saved/${id}`, { query: f ? filterQuery(f) : undefined, signal })
export const putSavedReportShares = (id: number, shares: ApiShareInput[]) =>
  api.put<{ data: { shares: ApiSavedShare[]; people: number } }>(`/api/reports/saved/${id}/shares`, { shares })
export const searchShareTargets = (id: number, q: string, signal?: AbortSignal) =>
  api.get<{ data: { people: ApiShareTarget[] } }>(`/api/reports/saved/${id}/share-targets`, { query: { q }, signal })
