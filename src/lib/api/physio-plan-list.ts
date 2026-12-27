import { api } from "./client.ts"
import type { ApiPhysioPlanArea } from "./physio-plans.ts"
import type { ApiPhysioName } from "./physio-today.ts"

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

type Queued = { data: { id: number; status: "queued" | "ready" | "failed" } }

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * The xlsx of the whole list. The queue makes it: this asks until it is ready, two minutes at most, and gives null when it takes longer (asking again then
 * gives the same file). `signal` stops the asking when the page is left.
 */
export async function exportPhysioPlans(locale: "en" | "ar", signal: AbortSignal): Promise<Blob | null> {
  const path = "/api/physiotherapy/plans/export"
  const { id } = (await api.post<Queued>(path, { locale })).data
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await api.get<Queued>(`${path}/${id}`, { signal })).data
    if (status === "ready") return api.blob(`${path}/${id}/download`, { signal })
    if (status === "failed") throw new Error("The export was not made.")
  }
  return null
}
