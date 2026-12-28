import { api } from "./client.ts"
import type { ApiPhysioPlanArea } from "./physio-plans.ts"
import type { ApiPhysioName } from "./physio-today.ts"
import { queuedExport } from "./queued-export.ts"

/** Physiotherapy > Plans of care (PHY-05). Without `physiotherapy.clinical.view` the condition, the progress and the banner are null. */

export type ApiPhysioPlanProgress = "paused_red_flag" | "paused" | "report_due" | "on_track" | "slow"

export type ApiPhysioPlanRow = {
  no: string
  patient: ApiPhysioName & { id: number; initials: string }
  therapist: (ApiPhysioName & { id: number }) | null
  condition: { diagnosis: ApiPhysioName; area: ApiPhysioPlanArea } | null
  /** Null until the plan has a goal and two measurements. */
  progress: ApiPhysioPlanProgress | null
  report_due: boolean
  sessions_used: number
  sessions_planned: number
  next_session_at: string | null
  /** Active, sessions left and nothing booked. */
  late_to_book: boolean
}

/** The plan whose report is due longest. */
export type ApiPhysioPlanBanner = { no: string; patient: ApiPhysioName; doctor: ApiPhysioName | null; sessions_used: number; sessions_planned: number; next_session_at: string | null }

export type ApiPhysioPlanSummary = {
  active: number
  ending: number
  reports_due: number | null
  banner: ApiPhysioPlanBanner | null
  tabs: { today: number; therapists: number; plans: number }
}

export type ApiPhysioPlanPage = {
  data: ApiPhysioPlanRow[]
  meta: { total: number; page: number; per_page: number; last_page: number }
  /** On the first page only. */
  summary?: ApiPhysioPlanSummary
}

export const listPhysioPlans = (page: number, signal?: AbortSignal) => api.get<ApiPhysioPlanPage>("/api/physiotherapy/plans", { query: { page }, signal })

/** The xlsx of the whole list, made by the queue. Null when it takes longer than two minutes. */
export const exportPhysioPlans = (locale: "en" | "ar", signal: AbortSignal) => queuedExport("/api/physiotherapy/plans/export", { locale }, signal)
