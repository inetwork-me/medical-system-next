import { api } from "./client.ts"
import type { ApiPayMethod } from "./billing-invoice.ts"

/** Patients > Payments (PAT-13): shapes and call of the all-patients payments page (docs/api/patients-payments.md in the API repo). */

export const PAYMENT_CHIPS = ["all", "paid", "pending", "refunded", "insurance"] as const
export type ApiPaymentChip = (typeof PAYMENT_CHIPS)[number]

export const PAYMENT_PERIODS = ["month", "week", "today"] as const
export type ApiPaymentPeriod = (typeof PAYMENT_PERIODS)[number]

export type ApiPaymentStatus = "paid" | "pending" | "partial" | "refunded"

export type ApiPaymentRow = {
  id: number
  /** The receipt number: the invoice's number until receipts have their own series (D167). */
  no: string
  issued_at: string
  patient: { id: number; mrn: string; name_en: string; name_ar: string }
  service_en: string | null
  service_ar: string | null
  /** The method of the last payment, or null when nothing was paid. */
  method: ApiPayMethod | null
  /** The invoice is billed to an insurer. */
  insurance: boolean
  total: number
  status: ApiPaymentStatus
}

export type ApiPaymentKpis = {
  /** Paid less refunded in the period. */
  collected: number
  outstanding: number
  outstanding_count: number
  refunds: number
  refunds_count: number
  /** Insurance invoices of the period. */
  claims: number
  /** The insurer's share of those not sent yet. */
  claims_waiting: number
}

export type ApiPaymentsPage = {
  data: ApiPaymentRow[]
  meta: {
    period: ApiPaymentPeriod
    page: number
    per_page: number
    total: number
    last_page: number
    counts: Record<ApiPaymentChip, number>
    kpis: ApiPaymentKpis
  }
}

export type ApiPaymentsQuery = { status: ApiPaymentChip; period: ApiPaymentPeriod; q: string; page: number; per_page: number }

export const listPayments = (view: ApiPaymentsQuery, signal?: AbortSignal) =>
  api.get<ApiPaymentsPage>("/api/payments", { query: { status: view.status === "all" ? undefined : view.status, period: view.period, q: view.q || undefined, page: view.page, per_page: view.per_page }, signal })
