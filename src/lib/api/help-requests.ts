import { api } from "./client.ts"

/** Support requests (HLP-08): shapes and calls of /api/help/requests (docs/api/help-requests.md in the API repo). Times are UTC. */
export type ApiSupportType = "problem" | "howto" | "idea"
export type ApiSupportPriority = "low" | "normal" | "high" | "urgent"
export type ApiSupportStatus = "sent" | "in_progress" | "waiting" | "planned" | "solved" | "closed"
export type ApiSupportFilter = "open" | "waiting" | "solved" | "all"

export type ApiSupportRequestRow = {
  number: string
  subject: string
  type: ApiSupportType
  area: string
  /** Null for an idea. */
  priority: ApiSupportPriority | null
  status: ApiSupportStatus
  opened_by: { name: string; name_ar: string | null } | null
  updated_at: string
}

export type ApiSupportRequestList = {
  data: ApiSupportRequestRow[]
  meta: { total: number; sees_all: boolean }
  /** Counts and tiles come with the first rows only, and follow neither the search nor the filter. */
  counts: { open: number; waiting: number } | null
  tiles: { waiting_subject: string | null; first_reply_minutes: number | null; solved_this_month: number } | null
}

export function listSupportRequests(f: { filter: ApiSupportFilter; q: string; skip: number; take: number }, signal?: AbortSignal) {
  const p = new URLSearchParams({ filter: f.filter, skip: String(f.skip), take: String(f.take) })
  if (f.q) p.set("q", f.q)
  return api.get<ApiSupportRequestList>(`/api/help/requests?${p}`, { signal })
}

export const countOpenSupportRequests = () => api.get<{ data: { open: number } }>("/api/help/requests/badge")

/* ------------------------------------------------------------------ new request (HLP-09) */

export type ApiSupportReplyTime = { value: number; unit: "minutes" | "hours" | "working_days"; any_time: boolean }

/** An article (`key` is its slug) or a guide of the clinic (`key` is its id). */
export type ApiSupportSuggestion = { kind: "article" | "guide"; key: string; title_en: string; title_ar: string | null; minutes: number | null }

export type ApiSupportOptions = {
  areas: string[]
  branches: { id: number; name_en: string; name_ar: string | null }[]
  /** The branch of this session. */
  branch_id: number
  all_branches: boolean
  reply_times: Record<ApiSupportPriority, ApiSupportReplyTime | null> | null
  release: string | null
  notice_version: number
  source: ApiSupportSuggestion | null
  /** Why nobody here can send now; null when sending is open. */
  closed: "not_live" | "not_agreed" | null
}

export type ApiSupportFile = { id: number; name: string; size: number; mime: string }

/** The parts of the patient data steps a new request and a reply share. */
export type ApiSupportNotice = { notice: true; notice_version: number; file_id: number | null; file_checked: boolean; not_patient: { subject?: boolean; details?: boolean } }

export type ApiSupportSend = ApiSupportNotice & {
  request_key: string
  type: ApiSupportType
  area: string
  branch_id: number | null
  subject: string
  details: string | null
  priority: ApiSupportPriority | null
  article: string | null
  guide: number | null
  technical: { browser: string; page: string | null; error_code: string | null; error_at: string | null } | null
}

export const getSupportOptions = (from: { article?: string | null; guide?: string | null }, signal?: AbortSignal) => api.get<{ data: ApiSupportOptions }>("/api/help/requests/options", { query: from, signal })
export const sendSupportRequest = (body: ApiSupportSend) => api.post<{ data: { number: string } }>("/api/help/requests", body)
export const discardSupportFile = (id: number) => api.delete<null>(`/api/help/requests/files/${id}`)
/** POST, so what is typed stays out of the access logs. */
export const suggestHelp = (text: string, signal?: AbortSignal) => api.post<{ data: ApiSupportSuggestion[] }>("/api/help/suggest", { text }, { signal })

export function uploadSupportFile(file: File, onProgress?: (percent: number) => void) {
  const form = new FormData()
  form.append("file", file)
  return api.upload<{ data: ApiSupportFile }>("/api/help/requests/files", form, { onProgress })
}
