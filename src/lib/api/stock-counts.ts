import { api } from "./client.ts"

/** Stock > Counts (STK-06): shapes and calls of /api/stock/counts (docs/api/stock-counts.md in the API repo). Amounts are halalas. */
export type ApiStockCountStatus = "running" | "paused" | "awaiting_approval" | "closing" | "finished"

export type ApiStockCountPerson = { id: number; name: string; name_ar: string | null }

type Named = { name_en: string; name_ar: string }

export type ApiStockCount = {
  id: number
  number: string
  branch: Named & { id: number; key: string }
  /** null counts every product the branch keeps: the branch has no areas. */
  area: (Named & { id: number }) | null
  blind: boolean
  status: ApiStockCountStatus
  counters: ApiStockCountPerson[]
  total: number
  counted: number
  /** null for a counter of a blind count. `net_halalas` is below zero when the count is short; `sum_halalas` is short plus extra, for the limit. */
  differences: { items: number; net_halalas: number; sum_halalas: number } | null
  /** What waits for approval; null in every other status. */
  awaiting_halalas: number | null
  limit_halalas: number
  /** null without a difference, and for a counter of a blind count. Without `assigned` and `candidate` there is no one to give it to. */
  recount: { assigned: ApiStockCountPerson | null; candidate: ApiStockCountPerson | null } | null
  /** Why the stock of a large count could not be updated. */
  close_error: { code: string; product: Named | null } | null
  can: { count: boolean; pause: boolean; finish: boolean; approve: boolean }
}

export type ApiStockCountLine = Named & {
  id: number
  /** null for a counter of a blind count, as `difference`. */
  system: number | null
  counted: number | null
  damaged: number | null
  difference: number | null
  /** Given to a second person and not counted again yet. */
  recount: boolean
  can_enter: boolean
}

export type ApiStockCountLines = { data: ApiStockCountLine[]; meta: { page: number; last_page: number; total: number } }

/** `data` and `lines` are null when no count is open at the branch. `status` comes with a finish and an approval. */
export type ApiStockCountPage = { data: ApiStockCount | null; lines: ApiStockCountLines | null; status?: ApiStockCountStatus }

export type ApiStockCountBranch = Named & { id: number; key: string; has_open_count: boolean; areas: (Named & { id: number })[]; people: ApiStockCountPerson[] }

export type ApiStockCountInput = { branch_id: number; area_id: number | null; counters: number[]; blind: boolean }

const at = (id: number) => `/api/stock/counts/${id}`

export const getStockCount = (signal?: AbortSignal) => api.get<ApiStockCountPage>("/api/stock/counts/current", { signal })

export const listStockCountLines = (id: number, page: number, signal?: AbortSignal) => api.get<ApiStockCountLines>(`${at(id)}/lines`, { query: { page }, signal })

export const getStockCountOptions = (signal?: AbortSignal) => api.get<{ data: { session_branch_id: number; branches: ApiStockCountBranch[] } }>("/api/stock/counts/options", { signal })

/** 409 `count_running` when the branch has an open count, 422 `count_empty` when it keeps no product of the area. */
export const startStockCount = (input: ApiStockCountInput) => api.post<ApiStockCountPage>("/api/stock/counts", input)

export const pauseStockCount = (id: number, paused: boolean) => api.post<ApiStockCountPage>(`${at(id)}/pause`, { paused })

export const enterStockCount = (id: number, lineId: number, counted: number, damaged: number) =>
  api.put<{ data: { line: ApiStockCountLine; count: ApiStockCount } }>(`${at(id)}/lines/${lineId}`, { counted, damaged })

export const assignStockRecount = (id: number, userId: number) => api.post<ApiStockCountPage>(`${at(id)}/recount`, { user_id: userId })

/** 422 `count_no_batch` and 409 `count_changed` name the item in `product`. */
export const finishStockCount = (id: number, updateStock: boolean) => api.post<ApiStockCountPage>(`${at(id)}/finish`, { update_stock: updateStock })

export const approveStockCount = (id: number) => api.post<ApiStockCountPage>(`${at(id)}/approve`)

export const sendBackStockCount = (id: number) => api.post<ApiStockCountPage>(`${at(id)}/send-back`)
