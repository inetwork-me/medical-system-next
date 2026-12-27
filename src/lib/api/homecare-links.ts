import { api, publicApi } from "./client.ts"
import type { ApiHomecareCrewRole } from "./homecare-units.ts"

/** Home care > the tracking link of a visit and the public page behind it (HOM-07): docs/api/homecare-tracking.md in the API repo. */
export type ApiHomecareLink = {
  /** `over`: not home, moved to another day, or the day is over. `stopped`: by staff. */
  state: "none" | "active" | "locked" | "ended" | "cancelled" | "over" | "stopped"
  made_at: string | null
  made_by_en: string | null
  made_by_ar: string | null
  opened_at: string | null
  tries_left: number | null
}

/** `ask`: the date of birth; `open`: this browser passed it. The others have stopped. */
export type ApiHomeVisitState = "invalid" | "locked" | "ended" | "cancelled" | "over" | "ask" | "open"

/** What a patient sees after the date of birth: first names, the times, the ambulance and the team. */
export type ApiHomeVisitPage = {
  status: "assigned" | "on_the_way" | "at_patient"
  patient_en: string | null
  patient_ar: string | null
  /** The guardian's first name for a patient under 18. */
  guardian: string | null
  window_from: string
  window_to: string
  planned_at: string | null
  unit: string | null
  plate: string | null
  team: { name_en: string | null; name_ar: string | null; role: Exclude<ApiHomecareCrewRole, "driver"> }[]
  directions_left: number
}
export type ApiHomeVisitHospital = { name_en: string; name_ar: string; phone: string }
export type ApiHomeVisitRead = { state: ApiHomeVisitState; visit: ApiHomeVisitPage | null; ended_at: string | null }

const link = (no: string) => `/api/homecare/visits/${encodeURIComponent(no)}/link`
type LinkAnswer = { data: ApiHomecareLink }
export const getHomecareLink = async (no: string, signal?: AbortSignal) => (await api.get<LinkAnswer>(link(no), { signal })).data
/** A new link. The one before it stops for good. */
export const makeHomecareLink = async (no: string) => (await api.post<LinkAnswer>(link(no))).data
export const stopHomecareLink = async (no: string) => (await api.delete<LinkAnswer>(link(no))).data

const PAGE = "/api/public/home-visit"
/** The key goes in a header, so it is in no address and no access log of the API. */
const withKey = (key: string) => ({ headers: { "X-Visit-Key": key } })
export const homeVisitState = async (key: string, signal?: AbortSignal) => (await publicApi.post<{ data: { state: ApiHomeVisitState; hospital: ApiHomeVisitHospital } }>(`${PAGE}/state`, undefined, { ...withKey(key), signal })).data
export const openHomeVisit = async (key: string, birthDate: string) => (await publicApi.post<{ data: { state: "open"; visit: ApiHomeVisitPage } }>(`${PAGE}/open`, { birth_date: birthDate }, withKey(key))).data
export const readHomeVisit = async (key: string, signal?: AbortSignal) => (await publicApi.get<{ data: ApiHomeVisitRead }>(PAGE, { ...withKey(key), signal })).data
export const sendHomeVisitDirections = async (key: string, text: string) => (await publicApi.post<{ data: { directions_left: number } }>(`${PAGE}/directions`, { text }, withKey(key))).data
