import { api } from "./client.ts"
import type { ApiSalesChannel } from "./sales-orders.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Overview (SAL-11): shapes and calls of /api/sales/overview (docs/api/sales-overview.md in the API repo). Sales are before VAT, less credit notes, in SAR. */
export type ApiSalesOverviewChannel = {
  key: ApiSalesChannel
  amount: number
  /** Receipts or orders; for `business` the accounts of the group, for `subscription` the active subscriptions. */
  count: number
}

export type ApiSalesOverview = {
  /** Money of every branch, or of the branch of the session. What waits is always of the branch of the session. */
  scope: "all" | "branch"
  today: {
    /** The day in Riyadh. */
    day: string
    total: number
    receipts: number
    average: number | null
    /** Percent against the same weekday a week ago up to the same time; null with nothing to compare. */
    change: number | null
  }
  /** `from` and `before_from`: the first days of the running month and of the one before, in the calendar of the hospital. */
  month: { from: string; before_from: string; total: number; change: number | null; channels: ApiSalesOverviewChannel[] }
  /** 14 days, the last one is today. */
  days: { day: string; total: number }[]
  /** Null when Stock is off. */
  top: (ApiStockName & { product_id: number; sold: number; revenue: number })[] | null
  /** Null without `sales.prescriptions.view`, or with Stock off. */
  prescriptions: { waiting: number; longest_from: string | null } | null
  renewals: { week: number; failed: number }
  attention: {
    unpacked: { orders: number; oldest_at: string } | null
    /** The account that is late the longest. */
    overdue: (ApiStockName & { id: number; amount: number; days: number }) | null
    /** Null when Stock is off or this person may not see it. */
    low: number | null
  }
  /** The numbers on the tabs. */
  counts: { pharmacy: number | null; orders: number }
}

export const getSalesOverview = (signal?: AbortSignal) => api.get<{ data: ApiSalesOverview }>("/api/sales/overview", { signal })

/** The month so far by day and channel. Needs `sales.export`; the API logs it. */
export const exportSalesOverview = (locale: "en" | "ar", signal?: AbortSignal) => api.blob("/api/sales/overview/export", { query: { locale }, signal })
