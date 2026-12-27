import { api } from "./client.ts"

/** Home care > Ambulances (HOM-01): shapes and calls of /api/homecare/units (docs/api/homecare-ambulances.md in the API repo). */
export type ApiHomecareService = "ecg" | "defib" | "oxygen" | "iv_pump" | "ventilator" | "nebuliser" | "lab_cold_box" | "vaccine_cold_box" | "wound_kit"
export type ApiHomecareUnitFilter = "all" | "on_duty" | "available" | "maintenance"
export type ApiHomecareUnitStatus = "available" | "on_the_way" | "at_patient" | "delayed" | "maintenance" | "no_shift"
export type ApiHomecareCrewRole = "paramedic" | "nurse" | "driver"
export type ApiHomecareItemState = "ready" | "restocked" | "in_service"
export type ApiHomecareLicence = "scfhs" | "driving"

export type ApiHomecareCrew = { doctor_id: number; name_en: string; name_ar: string | null; role: ApiHomecareCrewRole; lead: boolean }
/** One day of an ambulance. The end can be on the next day. */
export type ApiHomecareShift = { date: string; starts_at: string; ends_at: string; crew: ApiHomecareCrew[] }
/** The newest check of the shift. */
export type ApiHomecareCheck = {
  at: string
  by_en: string | null
  by_ar: string | null
  oxygen: number | null
  lab_temp: number | null
  vaccine_temp: number | null
  items: Partial<Record<ApiHomecareService, ApiHomecareItemState>>
  oxygen_low: boolean
  lab_out: boolean
  vaccine_out: boolean
}

/** A visit as a card names it (HOM-02). */
export type ApiHomecareUnitVisit = {
  number: string
  status: "assigned" | "on_the_way" | "at_patient"
  patient_en: string | null
  patient_ar: string | null
  district: string
  /** Null for the driver of the ambulance. */
  service_en: string | null
  service_ar: string | null
  minutes: number
  planned_at: string | null
  arrived_at: string | null
  told_at: string | null
}

export type ApiHomecareUnit = {
  id: number
  /** "AMB-01", given by the server. */
  number: string
  plate: string
  base: string
  services: ApiHomecareService[]
  /** Sent back with a change: a change of somebody else in between is refused. */
  version: number
  status: ApiHomecareUnitStatus
  shift: ApiHomecareShift | null
  check: ApiHomecareCheck | null
  /** The visit it is on now, the next one, and today's counts. */
  visit: ApiHomecareUnitVisit | null
  next: ApiHomecareUnitVisit | null
  visits_today: number
  visits_done: number
  /** Waiting requests it is suggested for. */
  waiting: number
  /** A vaccine cold box went outside 2-8 degrees; the nurse lead has not cleared it. */
  vaccines_aside: boolean
  maintenance: { reason: string; started_at: string; expected_back_at: string; overdue: boolean } | null
}

export type ApiHomecareUnitList = {
  data: ApiHomecareUnit[]
  meta: {
    page: number
    per_page: number
    total: number
    last_page: number
    /** Of the whole branch: neither the filter nor the base changes them. */
    counts: Record<ApiHomecareUnitFilter, number>
    bases: string[]
    min_oxygen: number
  }
}

export type ApiHomecareUnitInput = { plate: string; base: string; services: ApiHomecareService[] }
export type ApiHomecareCrewPick = {
  doctor_id: number
  name_en: string
  name_ar: string | null
  staff_role: ApiHomecareCrewRole
  licences: { type: ApiHomecareLicence; expires: string }[]
  /** The ambulance they are on in these hours. */
  busy_on: string | null
}
export type ApiHomecareCrewPicks = { data: ApiHomecareCrewPick[]; meta: { page: number; last_page: number; total: number } }
export type ApiHomecareHours = { date: string; starts: string; ends: string }
export type ApiHomecareCheckInput = { oxygen?: number; lab_temp?: number; vaccine_temp?: number; items: ApiHomecareCheck["items"]; release_vaccines?: boolean }

type Person = { name_en: string | null; name_ar: string | null }
export type ApiHomecareLogRow = { id: number; reason: string; started_at: string; expected_back_at: string; ended_at: string | null; started_by: Person | null; ended_by: Person | null }
export type ApiHomecareLog = { data: ApiHomecareLogRow[]; meta: { page: number; last_page: number; total: number } }

type One = { data: ApiHomecareUnit }
const unit = (id: number) => `/api/homecare/units/${id}`

export const listHomecareUnits = (q: { filter: ApiHomecareUnitFilter; base: string | null }, page: number, signal?: AbortSignal) =>
  api.get<ApiHomecareUnitList>("/api/homecare/units", { query: { filter: q.filter === "all" ? undefined : q.filter, base: q.base ?? undefined, page: page > 1 ? page : undefined }, signal })
export const addHomecareUnit = (body: ApiHomecareUnitInput) => api.post<One>("/api/homecare/units", body)
export const changeHomecareUnit = (id: number, body: ApiHomecareUnitInput & { version: number; active?: false }) => api.patch<One>(unit(id), body)
export const setHomecareCrew = (id: number, h: ApiHomecareHours, crew: { doctor_id: number; role: ApiHomecareCrewRole; lead: boolean }[]) =>
  api.put<One>(`${unit(id)}/shifts/${h.date}`, { starts: h.starts, ends: h.ends, crew })
export const pickHomecareCrew = (id: number, h: ApiHomecareHours, search: string, page: number, signal?: AbortSignal) =>
  api.get<ApiHomecareCrewPicks>("/api/homecare/lookups/crew", { query: { unit: id, ...h, search: search.trim() || undefined, page: page > 1 ? page : undefined }, signal })
export const setHomecareCrewLicence = (doctor: number, body: { type: ApiHomecareLicence; number: string; expires: string }) => api.put<unknown>(`/api/homecare/crew/${doctor}/licence`, body)
export const checkHomecareUnit = (id: number, body: ApiHomecareCheckInput) => api.post<One>(`${unit(id)}/checks`, body)
/** `expected_back` is clinic time, "2027-01-07T09:00". */
export const startHomecareMaintenance = (id: number, body: { reason: string; expected_back: string }) => api.post<One>(`${unit(id)}/maintenance`, body)
export const endHomecareMaintenance = (id: number) => api.post<One>(`${unit(id)}/maintenance/end`)
export const listHomecareMaintenance = (id: number, page: number, signal?: AbortSignal) => api.get<ApiHomecareLog>(`${unit(id)}/maintenance`, { query: { page: page > 1 ? page : undefined }, signal })
