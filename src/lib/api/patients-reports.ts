import { api } from "./client.ts"

/** Patients > Reports (PAT-14): the index of the patient reports (docs/api/patients-reports.md in the API repo). */

export type ApiPatientReportKey = "activity" | "registrations" | "stay" | "visits" | "duplicates" | "incomplete"

export type ApiPatientReport = { key: ApiPatientReportKey }

export const listPatientReports = (signal?: AbortSignal) => api.get<{ data: ApiPatientReport[] }>("/api/patients/reports", { signal })

/* ---------------------------------------------------------------- one report (PAT-15) */

export type ApiReportPeriod = "all" | "last7"

export type ApiReportFilters = {
  period?: ApiReportPeriod
  branch?: number | null
  staff?: number | null
  doctor?: number | null
  clinic?: number | null
  dept?: number | null
  chip?: string | null
  page?: number
}

export type ApiPerson = { id: number; mrn: string; name_en: string; name_ar: string }
export type ApiNamed = { id: number; name_en: string; name_ar: string }
export type ApiStaff = { id: number; name: string }

export type ApiReportOptions = {
  staff?: ApiStaff[]
  branches?: ApiNamed[]
  doctors?: ApiNamed[]
  clinics?: ApiNamed[]
}

export type ApiReportMeta = { page: number; per_page: number; total: number; last_page: number }

export type ApiActivityRow = {
  id: number
  at: string | null
  staff: ApiStaff | null
  kind: "added" | "edited" | "deleted" | "merged" | "banned"
  patient: ApiPerson
  change: { event: string; reason?: string | null; vip?: boolean; type?: string | null }
  branch_id: number
}
export type ApiRegistrationRow = {
  id: number
  at: string | null
  patient: ApiPerson
  branch_id: number
  staff: ApiStaff | null
  source: null
  complete: boolean
  completeness: { complete: number; total: number }
}
export type ApiStayRow = {
  id: number
  patient: ApiPerson
  clinic: ApiNamed
  in: string | null
  out: string | null
  minutes: number
  doctor: { name_en: string; name_ar: string } | null
}
export type ApiVisitRow = {
  id: number
  at: string | null
  patient: ApiPerson
  doctor: ApiNamed
  clinic: ApiNamed
  booking: "online" | "walkin" | "phone" | "referral" | null
  status: "completed" | "inProgress" | "confirmed" | "pending" | "cancelled" | "noShow"
  amount: number | null
}
export type ApiDuplicateFile = {
  id: number
  mrn: string
  name_en: string
  name_ar: string
  phone: string | null
  whatsapp: string | null
  national_id: string | null
  birth_date: string | null
  visits: number
  last_visit_at: string | null
  branch_id: number
}
export type ApiDuplicateGroup = {
  id: number
  high: boolean
  reasons: ("phone" | "whatsapp" | "nationalId" | "nameBirth")[]
  matched: ("name" | "phone" | "whatsapp" | "nationalId" | "birth")[]
  keep: ApiDuplicateFile
  drop: ApiDuplicateFile
}
export type ApiIncompleteRow = {
  id: number
  patient: ApiPerson
  missing: ApiMissingField[]
  completeness: { complete: number; total: number }
  last_visit_at: string | null
  staff: ApiStaff | null
}
export type ApiMissingField = "nationalId" | "address" | "nationality" | "birthDate" | "phone" | "gender"

type ReportBase<K extends ApiPatientReportKey, Row, Kpis, Chart> = {
  report: K
  scope: "all" | "own"
  period: ApiReportPeriod
  range: { from: string; to: string }
  held_seconds: number
  options: ApiReportOptions
  kpis: Kpis
  chart: Chart
  chips: Record<string, number>
  rows: Row[]
  meta: ApiReportMeta
}

export type ApiActivityReport = ReportBase<"activity", ApiActivityRow, Record<string, never> | [], Record<string, never> | []>
export type ApiRegistrationsReport = ReportBase<
  "registrations",
  ApiRegistrationRow,
  {
    new: { value: number; change_percent: number | null }
    average: { value: number }
    busiest: { date: string; value: number } | null
    incomplete: { value: number; percent: number }
  },
  { per_day: { date: string; value: number }[] }
>
export type ApiStayReport = ReportBase<
  "stay",
  ApiStayRow,
  {
    average: { minutes: number | null; change_minutes: number | null; target: number }
    median: { minutes: number | null; target: number }
    longest: { minutes: number; clinic_id: number; patient: { mrn: string; name_en: string; name_ar: string } } | null
    over: { count: number; percent: number; of: number }
  },
  {
    by_clinic: { id: number; name_en: string; name_ar: string; average: number; visits: number }[]
    target: number
    steps: { step: "reception" | "waiting" | "consultation" | "labImaging" | "billing"; minutes: number | null }[]
  }
>
export type ApiVisitsReport = ReportBase<
  "visits",
  ApiVisitRow,
  {
    visits: { value: number; change_percent: number | null }
    completed: { percent: number; count: number }
    cancelled: { percent: number; count: number }
    revenue: { value: number; change_percent: number | null }
  },
  { by_clinic: { id: number; name_en: string; name_ar: string; value: number }[]; by_source: Record<"online" | "walkin" | "phone" | "referral", number> }
>
export type ApiDuplicatesReport = ReportBase<
  "duplicates",
  ApiDuplicateGroup,
  {
    groups: { value: number; new_this_week: number }
    affected: { value: number; percent: number }
    high: { value: number }
    merged: { value: number; before: number; change: number }
  },
  Record<string, never> | []
>
export type ApiIncompleteReport = ReportBase<
  "incomplete",
  ApiIncompleteRow,
  {
    files: { value: number }
    share: { percent: number; of: number }
    most: { field: ApiMissingField; value: number } | null
    completed: null
  },
  { fields: Record<ApiMissingField, number> }
>

export type ApiPatientReportData = {
  activity: ApiActivityReport
  registrations: ApiRegistrationsReport
  stay: ApiStayReport
  visits: ApiVisitsReport
  duplicates: ApiDuplicatesReport
  incomplete: ApiIncompleteReport
}

export const getPatientReport = <K extends ApiPatientReportKey>(report: K, filters: ApiReportFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiPatientReportData[K] }>(`/api/patients/reports/${report}`, { query: filters, signal })

export const exportPatientReport = <K extends ApiPatientReportKey>(report: K, filters: ApiReportFilters, signal?: AbortSignal) =>
  api.get<{ data: ApiPatientReportData[K]["rows"]; meta: { count: number } }>(`/api/patients/reports/${report}/export`, { query: { ...filters, page: undefined }, signal })

export const dismissPatientDuplicate = (id: number) => api.post<{ data: { id: number; dismissed: boolean } }>(`/api/patients/duplicates/${id}/dismiss`)
export const undoPatientDuplicate = (id: number) => api.post<{ data: { id: number; dismissed: boolean } }>(`/api/patients/duplicates/${id}/dismiss/undo`)
