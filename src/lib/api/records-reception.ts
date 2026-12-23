import { api } from "./client.ts"
import type { ApiMissingPatient, ApiMissingRule } from "./records-missing.ts"

/** Records > Visits > Reception list (REC-05): shapes and calls of the page (docs/api/records-reception.md in the API repo). */

export const RECEPTION_FILTERS = ["all", "to_call", "next_visit", "no_answer", "done"] as const
export type ApiReceptionFilter = (typeof RECEPTION_FILTERS)[number]
export type ApiReceptionStatus = Exclude<ApiReceptionFilter, "all">
/** What the patient's file lacks: the nationality, the nationality and the ID, or the ID number. */
export type ApiReceptionMissing = "nationality" | "both" | "id"

type Clinic = { id: number; name_en: string; name_ar: string }
/** The next appointment of the patient in this branch: the Riyadh day and the clinic. */
export type ApiReceptionNext = { date: string; clinic: Clinic | null }

export type ApiReceptionRow = {
  patient: ApiMissingPatient & { mobile: string | null }
  missing: ApiReceptionMissing
  status: ApiReceptionStatus
  /** Calls logged with no answer. */
  calls: number
  next: ApiReceptionNext | null
  /** Who saved the details and when (Riyadh time); null when the file was completed elsewhere. */
  done: { by: string; time: string } | null
  visits: number
  last_day: string | null
  clinic: Clinic | null
}

export type ApiReceptionTaskHead = {
  id: number
  rule: ApiMissingRule
  /** `YYYY-MM` */
  period: string
  sender: "records" | "reception"
  sent_on: string
  sent_time: string
  due: string | null
  from_return: string | null
}

export type ApiReceptionMeta = {
  task: ApiReceptionTaskHead
  today: string
  page: number
  per_page: number
  total: number
  last_page: number
  /** Of the whole list, never of the filter or the search. */
  counts: Record<ApiReceptionFilter, number>
  visits_filled: number
}

/** `meta.task` is null when nothing was sent to the reception of this branch yet. */
export type ApiReceptionList = { data: ApiReceptionRow[]; meta: ApiReceptionMeta | { task: null } }

export type ApiReceptionView = { filter: ApiReceptionFilter; q: string }

/** One page of a list; without an id, of the newest list of the branch. */
export const getReceptionList = (id: number | null, view: ApiReceptionView, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiReceptionList>(`/api/records/reception-tasks/${id ?? "latest"}`, { query: { filter: view.filter, q: view.q || undefined, page, per_page: perPage }, signal })

export type ApiReceptionCall = { data: { patient_id: number; status: "no_answer"; calls: number } }

/** Log a call nobody answered (409 `already_done` when the details are on file by now). */
export const logReceptionCallFor = (id: number, patientId: number) => api.post<ApiReceptionCall>(`/api/records/reception-tasks/${id}/calls`, { patient_id: patientId })

export type ApiReceptionPrintRow = {
  mrn: string
  name_en: string
  name_ar: string
  mobile: string | null
  missing: ApiReceptionMissing
  status: ApiReceptionStatus
  calls: number
  next: ApiReceptionNext | null
}
export type ApiReceptionPrint = { data: ApiReceptionPrintRow[]; meta: { task: ApiReceptionTaskHead } }

/** The whole list for the printed page; the print is logged on the server (more than 1,000 patients is a 422 `print_too_large`). */
export const printReceptionList = (id: number) => api.post<ApiReceptionPrint>(`/api/records/reception-tasks/${id}/print`)

/** The CSV of the list as shown, built and logged on the server. Needs records.visit.export too. */
export const exportReceptionList = (id: number, view: ApiReceptionView, locale: "en" | "ar") =>
  api.blob(`/api/records/reception-tasks/${id}/export`, { query: { filter: view.filter, q: view.q || undefined, locale } })
