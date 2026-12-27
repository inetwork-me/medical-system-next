import { api } from "./client.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Pharmacy > Batches and expiry (PHA-03): shapes and calls of /api/pharmacy/batches (docs/api/pharmacy-batches.md in the API repo). A row is one batch at one branch. */
export type ApiPharmacyBatchView = "all" | "in90" | "expired" | "closed"
/** `branch_id` null: the branch of the session. */
export type ApiPharmacyBatchFilters = { branch_id: number | "all" | null; supplier_id: number | null }

type Named = { id: number } & ApiStockName

/** What the confirmation and the card "Expired · act now" show of a batch. `cost` is per pack. */
export type ApiPharmacyBatchShort = {
  id: number
  short_en: string
  short_ar: string
  batch_no: string
  expires_on: string
  supplier: Named | null
  qty: number
  cost: number | null
  controlled: boolean
}

export type ApiPharmacyBatchRow = ApiPharmacyBatchShort &
  ApiStockName & {
    product_id: number
    branch: Named
    received_at: string | null
    price: number | null
    on_offer: boolean
    /** No packs left. */
    closed: boolean
    /** Between 31 and 90 days before its expiry: the counter takes it next at its branch, and the product is low at another branch. */
    sell_first: boolean
    low_elsewhere: boolean
    /** What the batch earned so far; null when nothing was sold or written off. */
    profit: number | null
  }

/** Every batch of the chosen branch and supplier, whatever the view. */
export type ApiPharmacyBatchSummary = {
  counts: Record<ApiPharmacyBatchView, number>
  tiles: {
    expired: { batches: number; cost: number }
    in30: number
    in90: number
    /** The last 30 days. `share` of the cost of what was sold: null when nothing was sold. */
    write_offs: { batches: number; cost: number; share: number | null }
  }
  /** The first ones only; `counts.expired` has them all. */
  expired: ApiPharmacyBatchShort[]
}

export type ApiPharmacyBatchList = {
  data: ApiPharmacyBatchRow[]
  meta: { today: string; session_branch_id: number | null; total: number; shown: number; more: boolean; summary?: ApiPharmacyBatchSummary }
}

export type ApiPharmacyBatchesClosed = { batches: number; packs: number; cost: number }
/** `qty` is what the screen showed: 409 when it changed. */
export type ApiPharmacyBatchesInput = { request_key: string; batches: { id: number; qty: number }[] }

const query = (f: ApiPharmacyBatchFilters) => ({ branch_id: f.branch_id ?? undefined, supplier_id: f.supplier_id ?? undefined })

export const listPharmacyBatches = (view: ApiPharmacyBatchFilters & { view: ApiPharmacyBatchView; offset: number; summary: boolean }, signal?: AbortSignal) =>
  api.get<ApiPharmacyBatchList>("/api/pharmacy/batches", { query: { ...query(view), view: view.view, offset: view.offset, summary: view.summary ? 1 : undefined }, signal })

/** The expired batches Write off and Return for all take: 200 at most, without controlled drugs. */
export const listExpiredPharmacyBatches = (f: ApiPharmacyBatchFilters) => api.get<{ data: ApiPharmacyBatchShort[] }>("/api/pharmacy/batches", { query: { ...query(f), bulk: 1 } })

export const writeOffPharmacyBatches = (body: ApiPharmacyBatchesInput) => api.post<{ data: ApiPharmacyBatchesClosed }>("/api/pharmacy/batches/write-off", body)
export const returnPharmacyBatches = (body: ApiPharmacyBatchesInput) => api.post<{ data: ApiPharmacyBatchesClosed }>("/api/pharmacy/batches/return", body)

/** 20% off until the batch is sold. 422 `offer_below_cost`: it would sell under its cost. */
export const offerPharmacyBatch = (id: number, requestKey: string) => api.post<{ data: { id: number; batch_no: string; price: number } }>(`/api/pharmacy/batches/${id}/offer`, { request_key: requestKey })

export const exportPharmacyBatches = (f: ApiPharmacyBatchFilters & { view: ApiPharmacyBatchView }, locale: string) =>
  api.blob("/api/pharmacy/batches/export", { query: { ...query(f), view: f.view, locale } })
