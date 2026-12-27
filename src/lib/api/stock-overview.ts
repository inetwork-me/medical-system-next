import { api } from "./client.ts"

/** Stock > Overview (STK-09): the shape and the call of /api/stock/overview (docs/api/stock-overview.md in the API repo). Amounts are at cost, before VAT, in riyals. */
export type ApiStockOverviewProduct = { id: number; name_en: string; name_ar: string; short_en: string; short_ar: string }

export type ApiStockOverview = {
  session_branch_id: number
  /** They add up to `value`. */
  branches: { id: number; name_en: string; name_ar: string; value: number }[]
  /** Without expired batches and without stock on its way between branches. */
  value: number
  out: { products: number; first: { product: ApiStockOverviewProduct; branch_id: number } | null }
  /** Batches that expire in 90 days, without the expired ones. */
  expiring: { batches: number; value: number }
  orders: { open: number; partly: number; total: number }
  attention: {
    /** A product that is out at one branch while another has it. */
    move: { product: ApiStockOverviewProduct; from_branch_id: number; to_branch_id: number; have: number; qty: number } | null
    /** Low and out together. */
    below_reorder: number
    draft: { id: number; branch_id: number; supplier: { id: number; name_en: string; name_ar: string } } | null
    /** The open count of the branch of the session, while it has differences. `started_on` is a Saudi day, `started_time` is HH:MM. */
    count: { branch_id: number; differences: number; started_on: string; started_time: string; today: boolean } | null
  }
}

export const getStockOverview = (signal?: AbortSignal) => api.get<{ data: ApiStockOverview }>("/api/stock/overview", { signal })
