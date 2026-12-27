import { api } from "./client.ts"

/** Stock > Batches and expiry (STK-04): shapes and calls of /api/stock/batches (docs/api/stock-batches.md in the API repo). */
export type ApiStockExpiryState = "expired" | "in30" | "in90"

export type ApiStockExpiryRow = {
  id: number
  product_id: number
  name_en: string
  name_ar: string
  short_en: string
  short_ar: string
  batch_no: string
  branch_id: number
  branch_en: string
  branch_ar: string
  /** Saudi day, 2027-03-31. */
  expires_on: string
  qty: number
  /** What is left at the cost of the batch, in riyals. */
  value: number
  state: ApiStockExpiryState
}

export type ApiStockExpiryTiles = {
  expired: number
  /** The branches with expired stock, in branch order. */
  blocked_at: { id: number; name_en: string; name_ar: string }[]
  in30: number
  /** Includes `in30`, leaves expired batches out. */
  in90: number
  in90_value: number
  /** Every batch with stock left. */
  batches: number
}

export type ApiStockExpiryList = {
  data: ApiStockExpiryRow[]
  meta: { page: number; per_page: number; total: number; last_page: number; session_branch_id: number; tiles: ApiStockExpiryTiles }
}

export const listStockExpiry = (page: number, signal?: AbortSignal) => api.get<ApiStockExpiryList>("/api/stock/batches/expiry", { query: { page }, signal })

/** 409 `batch_not_expired` or `batch_empty` (someone else wrote it off): read the list again. */
export const writeOffStockBatch = (id: number) => api.post<null>(`/api/stock/batches/${id}/write-off`)

type Queued = { data: { id: number; status: "queued" | "ready" | "failed" } }

const POLLS = 80
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * The CSV of the whole list. The API answers with the file, or, when the list is long, with a queued export: then this asks until it is ready (two minutes at
 * most). `signal` stops the asking when the page is left.
 */
export async function exportStockExpiry(locale: "en" | "ar", signal: AbortSignal): Promise<Blob> {
  const path = "/api/stock/batches/expiry/export"
  const first = await api.blob(path, { query: { locale }, signal })
  if (!first.type.includes("json")) return first

  const { id } = (JSON.parse(await first.text()) as Queued).data
  for (let i = 0; i < POLLS; i++) {
    await wait(i < 5 ? 500 : 1600)
    signal.throwIfAborted()
    const { status } = (await api.get<Queued>(`${path}/${id}`, { signal })).data
    if (status === "ready") return api.blob(`${path}/${id}/download`, { signal })
    if (status === "failed") break
  }
  throw new Error("The export was not made.")
}
