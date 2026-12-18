import { api } from "./client.ts"

/** Settings > Numbering and formats (SET-03): shapes and calls of /api/settings/numbering (docs/api/settings-numbering.md in the API repo). */
export type ApiDatePart = "none" | "YY" | "YYMM" | "YYMMDD"
export type ApiReset = "never" | "daily" | "monthly" | "yearly"
export type ApiDocKey = "mrn" | "visit" | "invoice" | "credit" | "rx" | "lab" | "request" | "contract"

export type ApiNumberFormat = { prefix: string; date_part: ApiDatePart; digits: number; reset: ApiReset; pattern: string }

export type ApiNumberingDoc = {
  key: ApiDocKey
  current: ApiNumberFormat
  /** A saved format that has not started yet. */
  pending: (ApiNumberFormat & { starts_on: string }) | null
  next_counter: number
  next_number: string
}

export type ApiPreferences = {
  calendar: "hijri" | "gregorian"
  date_format: "dMonY" | "dmy" | "iso"
  hijri: "documents" | "everywhere" | "off"
  time_format: "24" | "12"
  week_start: "sun" | "sat" | "mon"
  digits: "latin" | "arabic"
  currency: "SAR"
  language: "ar" | "en"
  time_zone: "Asia/Riyadh"
}

export type NumberingPage = { data: { documents: ApiNumberingDoc[]; preferences: ApiPreferences }; meta: { today: string } }
export type NumberingDocOne = { data: ApiNumberingDoc; meta: { today: string } }
export type PreferencesOne = { data: ApiPreferences }

export type NumberFormatInput = { prefix: string; date_part: ApiDatePart; digits: number; reset: ApiReset }

export const getNumbering = (signal?: AbortSignal) => api.get<NumberingPage>("/api/settings/numbering", { signal })
export const putNumberFormat = (doc: ApiDocKey, body: NumberFormatInput) => api.put<NumberingDocOne>(`/api/settings/numbering/${doc}`, body)
export const putPreferences = (body: Partial<ApiPreferences>) => api.put<PreferencesOne>("/api/settings/preferences", body)
