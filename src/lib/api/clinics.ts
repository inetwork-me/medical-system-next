import { api } from "./client.ts"
import type { ApiClinicHomeCounts } from "./home-visits.ts"
import type { ApiAffected, ApiPlanRun, ApiPlanRunRef } from "./doctor-schedule.ts"

/** Clinics > Clinics (CLN-01): shapes and calls of /api/clinics (docs/api/clinics.md in the API repo). */
export type ApiClinicStatus = "open" | "busy" | "paused"

/** `head`, `doctors`, `rooms` and `today` are null until Doctors, Rooms and the visit counters exist. */
export type ApiClinicRow = {
  id: number
  name_en: string
  name_ar: string
  icon: string
  tone: string
  floor: number | null
  wing: string | null
  branch: { name_en: string; name_ar: string }
  /** `code` is null when the specialty is not in the Nabdi catalogue (CLN-12). */
  specialty: { code: string | null; name_en: string; name_ar: string } | null
  status: ApiClinicStatus
  paused_from: string | null
  paused_until: string | null
  pause_note: string | null
  /** Open right now, from the hours, closures and pause of the clinic (Saudi time); `closes_at` is null while it is closed. */
  open_now: boolean
  closes_at: string | null
  is_new: boolean
  /** The set-up steps of a new clinic; null for a clinic that is not new. */
  checklist: ApiClinicChecklist | null
  head: { initials: string; name_en: string; name_ar: string } | null
  doctors: number | null
  rooms: number | null
  today: { seen: number; booked: number; waiting: number; avg_wait: number } | null
  /** Today's home visits of the Home care clinic, null for the others. */
  home: ApiClinicHomeCounts | null
}

export type ApiClinicCounts = { all: number; open: number; busy: number; paused: number }

export type ClinicList = {
  data: ApiClinicRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; counts: ApiClinicCounts }
}

/** The four KPI figures; null where the figure has no source yet. */
export type ClinicsSummary = {
  clinics: number
  open: number
  doctors_on_duty: number | null
  doctors: number | null
  patients_today: number | null
  patients_change_pct: number | null
  avg_wait_min: number | null
}

export type ClinicQuery = { search: string; status: ApiClinicStatus | null; /** Rows per page (the API default is 50, at most 100). */ perPage?: number }

const query = (q: ClinicQuery) => ({ q: q.search.trim() || undefined, status: q.status ?? undefined, per_page: q.perPage })

export const listClinics = (q: ClinicQuery, signal?: AbortSignal) => api.get<ClinicList>("/api/clinics", { query: query(q), signal })
export const getClinicsSummary = (signal?: AbortSignal) => api.get<{ data: ClinicsSummary }>("/api/clinics/summary", { signal })
export const exportClinics = (q: ClinicQuery, locale: "en" | "ar") => api.blob("/api/clinics/export", { query: { ...query(q), locale } })

/* ---- New clinic (CLN-02): GET /api/lookups/clinic-form and POST /api/clinics ---- */

/** An entry of the Nabdi specialty catalogue (CLN-12). */
export type ApiClinicSpecialty = { id: number; code: string; category: "medicine" | "dentistry" | "dermatology" | "therapy"; sort: number; name_en: string; name_ar: string }

/** The lists of the form in one answer. `branches` holds only the session branch; `doctors` are its active doctors. */
export type ApiClinicFormLists = {
  /** The 32 entries of the catalogue, in its order. */
  specialties: ApiClinicSpecialty[]
  /** The branches the user may create a clinic in, the session branch first. */
  branches: { id: number; name_en: string; name_ar: string }[]
  /** The branch the doctors are of: the one asked for, by default the session branch. */
  branch_id: number
  doctors: { id: number; name_en: string; name_ar: string; initials: string }[]
}

/** The fields of a clinic, for POST /api/clinics and the Settings save. Empty optional fields are null. */
export type NewClinicInput = {
  name_en: string
  name_ar: string
  /** A code of the catalogue, or "none" for Not on Nabdi. */
  specialty_code: string
  head_doctor_id: number | null
  ages_from: number | null
  ages_to: number | null
  floor: number | null
  wing: string | null
  ext: string | null
  whatsapp: string | null
  online_booking: boolean
  walk_ins: boolean
  eyes_tool: boolean
  dental_tool: boolean
}

/** The lists of the form; `branchId` picks whose doctors to list (by default the session branch). */
export const getClinicFormLists = (branchId?: string, signal?: AbortSignal) =>
  api.get<{ data: ApiClinicFormLists }>(branchId ? `/api/lookups/clinic-form?branch_id=${encodeURIComponent(branchId)}` : "/api/lookups/clinic-form", { signal })
/** `branch_id` is one of the branches of the form lists. */
export const createClinic = (body: NewClinicInput & { branch_id: number }) => api.post<{ data: ApiClinicRow }>("/api/clinics", body)

/* ---- Clinic page (CLN-03): GET /api/clinics/{id} and GET /api/clinics/{id}/overview ---- */

/** The five steps of "Before you open it". Hours and services stay false until their pages are on the API. */
export type ApiClinicChecklist = { name: boolean; location: boolean; hours: boolean; services: boolean; doctor: boolean }

/** The header of the clinic page. `rooms` is null until Rooms exists. */
export type ApiClinicPage = {
  id: number
  name_en: string
  name_ar: string
  icon: string
  tone: string
  floor: number | null
  wing: string | null
  ext: string | null
  branch: { name_en: string; name_ar: string }
  /** `code` is null when the specialty is not in the Nabdi catalogue (CLN-12). */
  specialty: { code: string | null; name_en: string; name_ar: string } | null
  status: ApiClinicStatus
  paused_from: string | null
  paused_until: string | null
  pause_note: string | null
  /** Open right now, from the hours, closures and pause of the clinic (Saudi time); `closes_at` is null while it is closed. */
  open_now: boolean
  closes_at: string | null
  is_new: boolean
  ages_from: number | null
  ages_to: number | null
  online_booking: boolean
  doctors: number
  rooms: number | null
  head: { id: number; name_en: string; name_ar: string; initials: string } | null
  /** The doctor picked as head whose first day has not come, with that day. */
  next_head: { id: number; name_en: string; name_ar: string; initials: string; starts_on: string } | null
  checklist: ApiClinicChecklist
  /** The settings form (CLN-04). */
  specialty_id: number | null
  head_doctor_id: number | null
  whatsapp: string | null
  walk_ins: boolean
  eyes_tool: boolean
  dental_tool: boolean
  pause_reason: ClinicPauseReason | null
  offers_home_visits: boolean
  /** Why the switch cannot be on: the branch has no home visits, or this kind of clinic does not switch them here. */
  home_visits_off: "clinic" | "branch" | null
}

/** One doctor of the clinic. `status` (today's state) has no source yet and is null. */
export type ApiDutyDoctor = { id: number; name_en: string; name_ar: string; initials: string; status: null }

/**
 * The Overview cards. `flow`, `month`, `queue` and `rooms` have no source yet (visits, rooms and daily counters are not built)
 * and are null; `doctors_on_duty.on` is null except for a paused clinic (0).
 */
export type ApiClinicOverview = {
  flow: null
  month: null
  doctors_on_duty: { on: number | null; all: number; rows: ApiDutyDoctor[] }
  queue: null
  rooms: null
}

export type ClinicPauseReason = "leave" | "renovation" | "training" | "other"

/* ---- Clinic settings, pause and archive (CLN-04): /api/clinics/{id} ---- */

/** The settings form. The branch is fixed for the clinic and is not sent. */
export type ClinicSettingsInput = NewClinicInput & { offers_home_visits?: boolean }

/** Where the bookings of the paused days go: `spread` = each keeps its doctor and takes the next free time after the pause. */
export type ClinicPlan = { mode: "spread" | "cancel" }

export type ClinicPauseInput = { from: string; until: string; reason: ClinicPauseReason; plan?: ClinicPlan; notify?: boolean }

/** The booked visits in the dates and where they would go on the next open days (`next_days` is null when the list is too long to simulate). */
export type ApiClinicPausePreview = { total: number; next_days: { days: { date: string; n: number }[]; waiting: number } | null }

/** What a pause or an archive did to the bookings. A long plan runs in the queue: poll `getClinicPlanRun`. */
export type ApiClinicWriteResult = {
  total: number
  moved: number
  cancelled: number
  unplaced: ApiAffected | null
  plan_run: ApiPlanRunRef | null
  clinic?: ApiClinicPage
  notify?: boolean
}

const settingsPath = (id: string) => `/api/clinics/${encodeURIComponent(id)}`

export const saveClinicSettings = (id: string, body: ClinicSettingsInput) => api.patch<{ data: ApiClinicPage }>(settingsPath(id), body)
export const getClinicPausePreview = (id: string, from: string, until: string, signal?: AbortSignal) =>
  api.get<{ data: ApiClinicPausePreview }>(`${settingsPath(id)}/pause-preview`, { query: { from, until }, signal })
export const pauseClinic = (id: string, body: ClinicPauseInput) => api.post<{ data: ApiClinicWriteResult }>(`${settingsPath(id)}/pause`, body)
export const resumeClinic = (id: string) => api.post<{ data: { clinic: ApiClinicPage } }>(`${settingsPath(id)}/resume`)
export const archiveClinic = (id: string, plan?: ClinicPlan) => api.post<{ data: ApiClinicWriteResult }>(`${settingsPath(id)}/archive`, plan ? { plan } : {})
export const unarchiveClinic = (id: string) => api.post<{ data: { clinic: ApiClinicPage } }>(`${settingsPath(id)}/unarchive`)
export const getClinicPlanRun = (id: string, run: number, signal?: AbortSignal) => api.get<{ data: ApiPlanRun }>(`${settingsPath(id)}/plan-runs/${run}`, { signal })

export const getClinic = (id: string, signal?: AbortSignal) => api.get<{ data: ApiClinicPage }>(`/api/clinics/${encodeURIComponent(id)}`, { signal })
export const getClinicOverview = (id: string, signal?: AbortSignal) => api.get<{ data: ApiClinicOverview }>(`/api/clinics/${encodeURIComponent(id)}/overview`, { signal })

/** One room of the Rooms tab (CLN-07). `status` is already `closed` for every room of a paused clinic. `since` is an ISO time. */
export type ApiRoomType = "consultation" | "procedures" | "vaccination" | "dental" | "eye"
export type ApiRoom = {
  id: number
  number: string
  type: ApiRoomType
  status: "in_use" | "free" | "cleaning" | "closed"
  occupant: { name_en: string; name_ar: string } | null
  since: string | null
  ready_in: number | null
  equipment: { name_en: string; name_ar: string }[]
}
export type ApiRoomList = { data: ApiRoom[]; meta: { total: number; next_number: string } }
export type NewRoomInput = { number: string; type: ApiRoomType; equipment: string[] }

export const getClinicRooms = (id: string, signal?: AbortSignal) => api.get<ApiRoomList>(`/api/clinics/${encodeURIComponent(id)}/rooms`, { signal })
export const addClinicRoom = (id: string, body: NewRoomInput) => api.post<{ data: ApiRoom }>(`/api/clinics/${encodeURIComponent(id)}/rooms`, body)

/** One tile of the Rooms board (CLN-10): the room, its floor (first digit of the number), its state and its clinic. */
export type ApiBoardRoom = {
  id: number
  number: string
  floor: number
  status: "in_use" | "free" | "cleaning" | "closed"
  clinic: { id: number; name_en: string; name_ar: string }
}

export const getRoomsBoard = (signal?: AbortSignal) => api.get<{ data: ApiBoardRoom[] }>("/api/rooms/board", { signal })

/* ---- Services & prices (CLN-08): /api/clinics/{id}/services ---- */

export type ApiPayer = "cash" | "bupa" | "tawuniya" | "medgulf"
/** Whole SAR excluding VAT, in the fixed payer order. */
export type ApiPrices = Record<ApiPayer, number>

/** `prices` are the four prices in force today; `pending` is the saved change from a later date, or null. */
export type ApiClinicService = {
  id: number
  name_en: string
  name_ar: string
  code: string
  minutes: number
  active: boolean
  prices: ApiPrices
  pending: { from: string; prices: ApiPrices } | null
}

export type ClinicServiceList = {
  data: ApiClinicService[]
  meta: { page: number; per_page: number; total: number; last_page: number }
}

/** The body of POST /api/clinics/{id}/services. An empty code is sent as null; the API works out the insurer prices. */
export type NewClinicServiceInput = { name: string; code: string | null; minutes: number; cash: number; same_price: boolean }

const servicesPath = (clinic: string) => `/api/clinics/${encodeURIComponent(clinic)}/services`

export const listClinicServices = (clinic: string, search: string, perPage: number, signal?: AbortSignal) =>
  api.get<ClinicServiceList>(servicesPath(clinic), { query: { q: search.trim() || undefined, per_page: perPage }, signal })
export const addClinicService = (clinic: string, body: NewClinicServiceInput) => api.post<{ data: ApiClinicService }>(servicesPath(clinic), body)
export const setClinicServiceActive = (clinic: string, service: number, active: boolean) =>
  api.patch<{ data: ApiClinicService }>(`${servicesPath(clinic)}/${service}`, { active })
export const saveClinicServicePrices = (clinic: string, service: number, prices: ApiPrices, appliesFrom: string) =>
  api.put<{ data: ApiClinicService }>(`${servicesPath(clinic)}/${service}/prices`, { ...prices, applies_from: appliesFrom })

/* ---- Schedule (CLN-05): /api/clinics/{id}/schedule, /schedule/hours, /booking-rules, /closures ---- */

/** A day of the week, 0 (Sunday) to 6 (Saturday), with its shifts as `HH:MM`; no shift means closed. */
export type ApiScheduleDay = { weekday: number; shifts: { start: string; end: string }[] }
export type ApiBookingRules = {
  slot_minutes: number
  gap_minutes: number
  max_days_ahead: number
  online_booking: boolean
  walk_ins: boolean
  /** Read only: the page has no field for it yet. */
  walk_ins_per_hour: number
}
export type ApiClosure = { id: number; date: string; reason: string; kind: "half_day" | "holiday" }
export type ApiSchedule = { days: ApiScheduleDay[]; rules: ApiBookingRules; closures: ApiClosure[] }
/** The fields of PATCH /booking-rules; send only what changed. */
export type ApiBookingRulesChange = Partial<Pick<ApiBookingRules, "slot_minutes" | "gap_minutes" | "max_days_ahead" | "online_booking" | "walk_ins">>
export type NewClosureInput = { date: string; reason: string | null; kind: "half_day" | "holiday" }

const clinicPath = (clinic: string) => `/api/clinics/${encodeURIComponent(clinic)}`

export const getClinicSchedule = (clinic: string, signal?: AbortSignal) => api.get<{ data: ApiSchedule }>(`${clinicPath(clinic)}/schedule`, { signal })
export const saveClinicHours = (clinic: string, days: ApiScheduleDay[]) => api.put<{ data: { days: ApiScheduleDay[] } }>(`${clinicPath(clinic)}/schedule/hours`, { days })
export const saveClinicBookingRules = (clinic: string, change: ApiBookingRulesChange) => api.patch<{ data: ApiBookingRules }>(`${clinicPath(clinic)}/booking-rules`, change)
export const addClinicClosure = (clinic: string, body: NewClosureInput) => api.post<{ data: ApiClosure }>(`${clinicPath(clinic)}/closures`, body)

/* ---- Doctors of a clinic (CLN-06): /api/clinics/{id}/doctors ---- */

export type ApiClinicDoctorRole = "specialist" | "consultant" | "resident"
export type ApiClinicDoctorDays = "sun_tue_thu" | "sun_thu" | "sat_wed" | "mon_wed"
export type ApiClinicDoctorHours = "16:00-22:00" | "08:00-16:00" | "14:00-22:00" | "08:00-14:00"

/** `today`, `month_visits` and `rating` are null until their sources exist; `days`/`hours` are null for a doctor linked before these were picked.
 * `visiting_head` is the head of this clinic who has another main clinic or none (D249, D253): their room, days and hours are null here, and they cannot be removed. */
export type ApiClinicDoctor = {
  id: number
  name_en: string
  name_ar: string
  initials: string
  role: ApiClinicDoctorRole
  staff_role: "doctor" | "nurse" | "therapist"
  title_en: string | null
  title_ar: string | null
  visiting_head: boolean
  room: string | null
  days: ApiClinicDoctorDays | null
  hours: ApiClinicDoctorHours | null
  starts_on: string | null
  starts_tomorrow: boolean
  today: null
  month_visits: number | null
  rating: number | null
}
export type ApiClinicDoctorCandidate = {
  id: number
  name_en: string
  name_ar: string
  initials: string
  specialty: { name_en: string; name_ar: string } | null
}
export type NewClinicDoctorInput = {
  doctor_id: number
  role: ApiClinicDoctorRole
  room: string | null
  days: ApiClinicDoctorDays
  hours: ApiClinicDoctorHours
}

const clinicDoctorsPath = (clinic: string) => `/api/clinics/${encodeURIComponent(clinic)}/doctors`

export const listClinicDoctors = (clinic: string, signal?: AbortSignal) =>
  api.get<{ data: ApiClinicDoctor[]; meta: { total: number } }>(clinicDoctorsPath(clinic), { signal })
export const listClinicDoctorCandidates = (clinic: string, signal?: AbortSignal) =>
  api.get<{ data: ApiClinicDoctorCandidate[]; meta: { total: number } }>(`/api/clinics/${encodeURIComponent(clinic)}/doctor-candidates`, { signal })
export const addClinicDoctor = (clinic: string, body: NewClinicDoctorInput) => api.post<{ data: ApiClinicDoctor }>(clinicDoctorsPath(clinic), body)
export const removeClinicDoctor = (clinic: string, doctor: number) => api.delete<{ data: { id: number } }>(`${clinicDoctorsPath(clinic)}/${doctor}`)
export const restoreClinicDoctor = (clinic: string, doctor: number) => api.post<{ data: ApiClinicDoctor }>(`${clinicDoctorsPath(clinic)}/${doctor}/restore`)

/* ---- Price list of all clinics (CLN-09): GET /api/clinics/services and /api/clinics/services/export ---- */

/** A service of the all-clinics list: the clinic's service plus its clinic. Edits use the clinic's own routes above. */
export type ApiPriceListRow = ApiClinicService & { clinic: { id: number; name_en: string; name_ar: string } }
export type ApiPriceList = { data: ApiPriceListRow[]; meta: ClinicServiceList["meta"] }
/** `clinic` is a clinic id, or null for every clinic. */
export type PriceListQuery = { clinic: string | null; search: string }

const priceQuery = (q: PriceListQuery) => ({ clinic_id: q.clinic ?? undefined, q: q.search.trim() || undefined })

export const listPriceList = (q: PriceListQuery, perPage: number, signal?: AbortSignal) =>
  api.get<ApiPriceList>("/api/clinics/services", { query: { ...priceQuery(q), per_page: perPage }, signal })
export const exportPriceList = (q: PriceListQuery, locale: "en" | "ar") => api.blob("/api/clinics/services/export", { query: { ...priceQuery(q), locale } })

/* ---- Clinics report (CLN-11): GET /api/clinics/report and /api/clinics/report/export ---- */

/** One clinic of the report. A figure with no data is null; `revenue_k` is also null without a Reports grant (D16). */
export type ApiClinicReportRow = {
  id: number
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  status: ApiClinicStatus
  visits: number
  utilisation_pct: number | null
  avg_wait_min: number | null
  no_show_pct: number | null
  revenue_k: number | null
}
export type ApiClinicReport = { data: ApiClinicReportRow[]; meta: { from: string; to: string; total: number; revenue: boolean } }

export const getClinicReport = (signal?: AbortSignal) => api.get<ApiClinicReport>("/api/clinics/report", { signal })
export const exportClinicReport = (locale: "en" | "ar") => api.blob("/api/clinics/report/export", { query: { locale } })
