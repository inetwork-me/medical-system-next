import { api } from "./client.ts"
import { queuedExport } from "./queued-export.ts"
import type { ApiPharmacyLookups } from "./pharmacy-products.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Pharmacy > Profit and loss (PHA-05): shapes and calls of /api/pharmacy/pnl (docs/api/pharmacy-pnl.md in the API repo). */
export type ApiPnlPeriod = "month" | "last30" | "year"

/** Revenue is before VAT, after offers, with the insurer's part in it. */
export type ApiPnlFigures = { sold: number; revenue: number; cost: number; write_off_qty: number; write_offs: number; profit: number }

export type ApiPnlWeek = { from: string; to: string; profit: number; now: boolean }

export type ApiPnlSupplier = { id: number; batches: number; margin: number | null; write_offs: number; profit: number; most_write_offs: boolean } & ApiStockName

export type ApiPharmacyPnl = {
  today: string
  from: string
  session_branch_id: number | null
  /** Only those the user may see. */
  branches: ApiPharmacyLookups["branches"]
  /** `points`: the margin against the period of the same length before; null when either had no revenue. */
  tiles: ApiPnlFigures & { write_off_batches: number; margin: number | null; points: number | null }
  /** The weeks and the suppliers are always those of the last 30 days. */
  weeks: ApiPnlWeek[]
  /**
   * The first ones by profit, then the one with the most write-offs when it is not among them. `total` and `profit` count every supplier; `next` is the offset
   * of the next ones, and so also the number of `rows` in the order of profit.
   */
  suppliers: { rows: ApiPnlSupplier[]; total: number; next: number | null; profit: number }
}

export type ApiPnlBatch = { id: number; short_en: string; short_ar: string; batch_no: string; supplier: ApiStockName | null; unit_cost: number | null; avg_sold: number | null; margin: number | null } & ApiPnlFigures

/** Every batch of the filter, not only those on the screen. */
export type ApiPnlTotal = { count: number; avg_sold: number | null; margin: number | null } & ApiPnlFigures

/** `branch_id` null: the branch of the session. */
export type ApiPnlFilters = { period: ApiPnlPeriod; branch_id: number | "all" | null }

const query = (f: ApiPnlFilters) => ({ period: f.period, branch_id: f.branch_id ?? undefined })

export const getPharmacyPnl = (period: ApiPnlPeriod, signal?: AbortSignal) => api.get<{ data: ApiPharmacyPnl }>("/api/pharmacy/pnl", { query: { period }, signal })

/** The next 20 suppliers by profit, always of the last 30 days. `offset` is `next` of the answer before. */
export const listPharmacyPnlSuppliers = (offset: number, signal?: AbortSignal) =>
  api.get<{ data: ApiPnlSupplier[]; meta: { total: number; next: number | null } }>("/api/pharmacy/pnl/suppliers", { query: { offset }, signal })

/** 20 batches after `offset`; the first page also has the total row. */
export const listPharmacyPnlBatches = (f: ApiPnlFilters, offset: number, signal?: AbortSignal) =>
  api.get<{ data: ApiPnlBatch[]; meta: { more: boolean; total?: ApiPnlTotal } }>("/api/pharmacy/pnl/batches", { query: { ...query(f), offset }, signal })

export const exportPharmacyPnl = (f: ApiPnlFilters, locale: string, signal: AbortSignal) =>
  queuedExport("/api/pharmacy/pnl/export", { period: f.period, branch_id: f.branch_id === null ? undefined : String(f.branch_id), locale }, signal)
