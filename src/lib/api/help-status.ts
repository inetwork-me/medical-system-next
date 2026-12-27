import { api } from "./client.ts"

/** Help > System status (HLP-04): shapes and calls of /api/help/status (docs/api/help-status.md in the API repo). Times are Saudi time, "2027-01-10 08:10". */
export type ApiHelpService = "app" | "nphies" | "zatca" | "nafath" | "yakeen" | "sms" | "whatsapp" | "email"
export type ApiHelpIncidentStep = "looking" | "found" | "update" | "solved"
export type ApiHelpIncident = {
  id: number
  title_en: string
  title_ar: string
  services: ApiHelpService[]
  started_at: string
  updated_at: string
  /** Newest first. */
  updates: { id: number; step: ApiHelpIncidentStep; text_en: string; text_ar: string; at: string }[]
}
export type ApiHelpMaintenance = { id: number; title_en: string; title_ar: string; text_en: string; text_ar: string; starts_at: string; ends_at: string; updated_at: string }
export type ApiHelpPastIncident = { id: number; title_en: string; title_ar: string; solved_at: string }
export type ApiHelpPastIncidents = { data: ApiHelpPastIncident[]; meta: { page: number; per_page: number; total: number } }
export type ApiHelpStatus = {
  incidents: ApiHelpIncident[]
  maintenance: ApiHelpMaintenance[]
  /** Why nothing is said about a service. */
  services: { key: ApiHelpService; reason: "not_available" | "third_party" }[]
  /** The first page. */
  past: ApiHelpPastIncidents
}

export const getHelpStatus = (signal?: AbortSignal) => api.get<{ data: ApiHelpStatus }>("/api/help/status", { signal })
export const listPastHelpIncidents = (page: number, signal?: AbortSignal) => api.get<ApiHelpPastIncidents>(`/api/help/status/past?page=${page}`, { signal })
