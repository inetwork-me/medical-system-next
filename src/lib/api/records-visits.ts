import { api } from "./client.ts"

/** Records > Visits (REC-02): shapes and calls of the visits list, the missing-data counts and the CSV export (docs/api/records-visits.md in the API repo). */

export type ApiVisitFilter = "today" | "here" | "open" | "month"
export const VISIT_FILTERS: ApiVisitFilter[] = ["today", "here", "open", "month"]

export type ApiVisitStatus = "waiting" | "with_doctor" | "checked_out" | "not_checked_out"

type Named = { name_en: string; name_ar: string }

/** One row. `day` and `time` are the Riyadh clock. `not_out` explains a "not checked out" row (the doctor finished, or the day ended). */
export type ApiVisitRow = {
  id: number
  number: string
  checked_in_at: string
  day: string
  time: string
  status: ApiVisitStatus
  not_out: { kind: "end_of_day" | "doctor"; date: string; time: string | null } | null
  missing: "nationality" | "id" | null
  type: string | null
  payer: string | null
  patient: ({ id: number; mrn: string } & Named) | null
  clinic: ({ id: number } & Named) | null
  doctor: ({ id: number; title_en: string | null; title_ar: string | null } & Named) | null
}

export type ApiVisitCounts = Record<ApiVisitFilter, number>

export type ApiVisitList = {
  data: ApiVisitRow[]
  meta: {
    today: string
    page: number
    per_page: number
    total: number
    last_page: number
    counts: ApiVisitCounts
    /** The clinic a doctor is limited to, null when every clinic is open to the user. */
    clinic_locked: number | null
    /** Page 1 only. */
    clinics?: ({ id: number } & Named)[]
  }
}

export type ApiVisitQuery = { filter: ApiVisitFilter; q: string; clinic: number | null }

export const listVisits = (view: ApiVisitQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiVisitList>("/api/records/visits", { query: { filter: view.filter, q: view.q || undefined, clinic: view.clinic ?? undefined, page, per_page: perPage }, signal })

export type ApiVisitMissingCounts = {
  data: { nationality: { visits: number; patients: number }; id: { visits: number; patients: number }; diagnosis: null }
}

export const getVisitMissingCounts = (signal?: AbortSignal) => api.get<ApiVisitMissingCounts>("/api/records/visits/missing-counts", { signal })

/** The CSV of the rows in view, built on the server (more than 5,000 rows is a 422 `export_too_large`). */
export const exportVisits = (view: ApiVisitQuery, locale: "en" | "ar") =>
  api.blob("/api/records/visits/export", { query: { filter: view.filter, q: view.q || undefined, clinic: view.clinic ?? undefined, locale, format: "csv" } })

/** Records > Visit page (REC-03): one read for the whole page (docs/api/records-visits.md in the API repo). Times are UTC instants; show them in Asia/Riyadh. */
export type ApiVisitPageActivityKind = "booked" | "checked_in" | "vitals" | "doctor_opened" | "paid" | "checked_out" | "not_checked_out"

export type ApiVisitPage = {
  id: number
  number: string
  status: ApiVisitStatus
  patient: ({ id: number; mrn: string; gender: string; age: number | null; flags: { new_patient: boolean; no_id: boolean; no_allergies: boolean } } & Named) | null
  timeline: {
    booked_at: string | null
    booked_via: string | null
    checked_in_at: string
    vitals_at: string | null
    vitals_by: string | null
    seen_from: string | null
    seen_to: string | null
    checked_out_at: string | null
    paid: boolean
    lab: boolean
    wait_minutes: number
    total_minutes: number | null
  }
  details: {
    number: string
    checked_in_at: string
    branch: Named | null
    clinic: ({ id: number } & Named) | null
    room: string | null
    doctor: ({ id: number; title_en: string | null; title_ar: string | null } & Named) | null
    type: string | null
    walk_in: boolean
    payer: string | null
    payer_class: string | null
    approval: string | null
    main_diagnosis: null
  }
  returns: {
    nationality: string | null
    id_type: string | null
    id_last: string | null
    diagnosis: { state: "later" | "missing"; value: null }
    type: string | null
    payer: string | null
    payer_class: string | null
    missing: number
    waiting: number
  }
  activity: { kind: ApiVisitPageActivityKind; at: string | null; by: string | null; via?: string | null; no_id?: boolean }[]
  can_edit_ids: boolean
}

/** `visit` is the visit number from the page URL (`?id=`). A visit outside the user's branch or clinic is a 404. */
export const getVisitPage = (visit: string, signal?: AbortSignal) => api.get<{ data: ApiVisitPage }>(`/api/records/visits/${encodeURIComponent(visit)}`, { signal })

/** Records that the visit summary was printed (the open event is written by the read above). */
export const recordVisitPrint = (visit: string, pages: number) => api.post<{ data: { recorded: boolean } }>("/api/records/access-events", { visit, action: "print", pages })
