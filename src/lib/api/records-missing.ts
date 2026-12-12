import { api } from "./client.ts"

/** Records > Visits with missing data (REC-04): shapes and calls of the page (docs/api/records-missing.md in the API repo). */

export type ApiMissingRule = "nationality" | "id"

type Named = { name_en: string; name_ar: string }

/** The patient of a row with the identity fields the dialogs start from. `version` is the file's version a save is checked against. */
export type ApiMissingPatient = {
  id: number
  mrn: string
  gender: string
  version: number
  nationality: string | null
  id_type: string | null
  id_number: string | null
} & Named

export type ApiMissingRow = {
  patient: ApiMissingPatient
  /** Visits of the month that lack the field. */
  visits: number
  /** Riyadh day (YYYY-MM-DD) of the last of them. */
  last_day: string
  clinic: ({ id: number } & Named) | null
}

export type ApiMissingList = {
  data: ApiMissingRow[]
  meta: {
    rule: ApiMissingRule
    period: string
    today: string
    page: number
    per_page: number
    total: number
    last_page: number
    counts: { nationality: { visits: number; patients: number }; id: { visits: number; patients: number }; diagnosis: null }
    fixed_today: { visits: number; last: { patient_name_en: string; patient_name_ar: string; by: string | null; time: string } | null }
  }
}

/** `period` is `YYYY-MM`; left out, the API reads this month. */
export type ApiMissingQuery = { rule: ApiMissingRule; period?: string; q: string }

export const listMissing = (view: ApiMissingQuery, page: number, perPage: number, signal?: AbortSignal) =>
  api.get<ApiMissingList>("/api/records/visits/missing", { query: { rule: view.rule, period: view.period, q: view.q || undefined, page, per_page: perPage }, signal })

export type ApiNationality = { key: string; name_en: string; name_ar: string }

export const getNationalities = (signal?: AbortSignal) => api.get<{ data: ApiNationality[] }>("/api/records/lookups/nationalities", { signal })

export type SaveIdsInput = { nationality: string; id_type: string; id_number: string; version: number; yakeen: boolean; period: string }
export type ApiSavedIds = { data: { id: number; version: number; changed: string[]; yakeen_checked: boolean; visits_filled: number; left: { nationality: number; id: number } } }

export const savePatientIds = (patientId: number, body: SaveIdsInput) => api.patch<ApiSavedIds>(`/api/patients/${patientId}/ids`, body)

export type ApiReceptionTask = { data: { id: number; rule: ApiMissingRule; period: string; patients: number; due: string | null } }

export const sendToReception = (body: { rule: ApiMissingRule; period?: string; from_return?: string }) => api.post<ApiReceptionTask>("/api/records/reception-tasks", body)

/** The CSV of the rule's patients, built on the server (more than 5,000 patients is a 422 `export_too_large`). */
export const exportMissing = (view: ApiMissingQuery, locale: "en" | "ar") =>
  api.blob("/api/records/visits/missing/export", { query: { rule: view.rule, period: view.period, q: view.q || undefined, locale } })
