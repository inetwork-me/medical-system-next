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
