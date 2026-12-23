import type { ApiApptStatus } from "./appointments.ts"
import type { ApiApptKpis } from "./appointments-list.ts"
import { api } from "./client.ts"

/** Appointments > Waiting room (APT-05): the board of today in one read (docs/api/appointments-waiting-room.md in the API repo). */

export type ApiWaitingColumn = "expected" | "waiting" | "withDoctor" | "done"

type Named = { name_en: string; name_ar: string }

/** One card. `start` is the Riyadh clock; the timers count from `arrived_at` and `called_in_at` with the server's `meta.now`. */
export type ApiWaitingCard = {
  id: number
  status: ApiApptStatus
  /** The status changes take it, so a stale click is refused. */
  version: number
  start: string
  patient: Named | null
  doctor: Named | null
  clinic: Named | null
  arrived_at: string | null
  called_in_at: string | null
  /** The visit's open invoice, for who may take a payment on it; null when there is none yet. */
  invoice_no: string | null
}

export type ApiWaitingBoard = {
  data: Record<ApiWaitingColumn, ApiWaitingCard[]>
  meta: {
    now: string
    date: string
    /** The real numbers; Done carries only its newest 3 cards until all are asked for. */
    counts: Record<ApiWaitingColumn, number>
    total: number
    kpis: ApiApptKpis
    longest_wait_minutes: number | null
  }
}

/** `refresh` marks the reads the page repeats by itself: the server audits them less often than an opening (D242). */
export const getWaitingRoom = (allDone: boolean, signal?: AbortSignal, refresh = false) =>
  api.get<ApiWaitingBoard>("/api/appointments/waiting-room", { query: { ...(allDone ? { done: "all" } : {}), ...(refresh ? { refresh: 1 } : {}) }, signal })
