import { api } from "./client.ts"

/** Records > Chart completion (REC-13): shapes and calls of the open items and of the reminders (docs/api/records-completion.md in the API repo). */

export type ApiCompletionKind = "unsigned" | "procedureNote" | "noCode" | "resultNotReviewed"

export type ApiCompletionRow = {
  id: number
  kind: ApiCompletionKind
  /** A UTC instant: when the gap opened. */
  opened_at: string
  /** Whole hours waited, counted by the server. */
  waiting_hours: number
  /** Waiting more than 48 hours: shown red. */
  over_48: boolean
  reminded_at: string | null
  /** The signed-in user is the doctor of this item. */
  mine: boolean
  /** Only on the user's own item: the note that Open goes to. */
  note_id: number | null
  patient: { id: number; mrn: string; name_en: string; name_ar: string; restricted: "vip" | null } | null
  /** `type` is the visit's type (new, follow_up, procedure, ...); `day` is the Asia/Riyadh day of the check-in. */
  visit: { number: string; type: string | null; day: string } | null
  doctor: { id: number; name_en: string; name_ar: string } | null
  /** Where the note of a physiotherapy session opens; null for every other item. */
  physio: { plan: string; session: string } | null
}

export type ApiCompletionTiles = {
  open: number
  doctors: number
  over_48: number
  done_week: number
  /** Null until an item has been closed in the last 30 days. */
  on_time_pct: number | null
  goal_pct: number
  /** Open items of other doctors with no reminder yet: what Remind all reaches. */
  remindable: number
}

export type ApiCompletionList = {
  data: ApiCompletionRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; tiles: ApiCompletionTiles }
}

export type ApiCompletionReminded = {
  data: { item_ids: number[]; doctors: number; reminded_at: string }
  meta: { tiles: ApiCompletionTiles }
}

export const listCompletion = (page: number, signal?: AbortSignal) => api.get<ApiCompletionList>("/api/records/completion", { query: { page }, signal })

/** One item, or every open item that has no reminder yet when `itemId` is left out (Remind all). The time is stored; nothing is sent yet. */
export const remindCompletion = (itemId?: number) => api.post<ApiCompletionReminded>("/api/records/completion/remind", itemId === undefined ? {} : { item_id: itemId })
