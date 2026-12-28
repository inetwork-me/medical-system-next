import { api } from "./client.ts"
import type { ApiSalesMethod } from "./sales-counter.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Subscriptions (SAL-09): shapes and calls of /api/sales/plans and /api/sales/subscriptions (docs/api/sales-subscriptions.md in the API repo). Amounts are in SAR with VAT; days are YYYY-MM-DD. */
export type ApiSubscriberGender = "male" | "female"
export type ApiSalePlanRepeats = "month" | "year"
export type ApiSalePlan = ApiStockName & {
  id: number
  about: string | null
  repeats: ApiSalePlanRepeats
  /** Null: free. */
  price: number | null
  /** What a payment takes; it may be a halala away from the price. */
  to_pay: number
  discount_pct: number
  free_delivery: boolean
  reminder: boolean
  /** Open for new sign-ups. */
  open: boolean
  /** Running subscriptions of every branch. */
  active: number
  /** Somebody is or was on it: it can be ended, not deleted. */
  used: boolean
  created_at: string | null
  created_by: ApiStockName | null
}
export type ApiSalePlanInput = { name: string; repeats: ApiSalePlanRepeats; price: number | null; discount_pct: number; free_delivery: boolean }

export type ApiSubscriberFilter = "all" | "week" | "failed" | "paused"
export type ApiSubscriberStatus = "active" | "paused" | "payment_due" | "ended"
export type ApiSubscriberHow = "delivery" | "pickup"
export type ApiSubscriber = {
  id: number
  patient: ApiStockName & { gender: ApiSubscriberGender | null }
  plan: ApiStockName & { id: number }
  /** How many. */
  items: number
  /** The items are of a prescription. */
  medicines: boolean
  status: ApiSubscriberStatus
  how: ApiSubscriberHow
  started_on: string
  next_on: string
  resume_on: string | null
  end_on: string | null
}
export type ApiSubscribers = { data: ApiSubscriber[]; meta: { page: number; per_page: number; total: number; last_page: number; counts: Record<ApiSubscriberFilter, number> } }

export type ApiSubscriberPatient = ApiStockName & { id: number; mrn: string }
export type ApiSubscriberFile = ApiSubscriberPatient & {
  gender: ApiSubscriberGender | null
  address_en: string | null
  address_ar: string | null
  /** The plans this patient is on now. */
  plan_ids: number[]
  /** The open prescriptions with a refill left; null without the permission to see them. */
  prescriptions: { id: number; no: string; refills_left: number; items: (ApiStockName & { id: number; qty: number })[] }[] | null
}

export type ApiSubscriptionPayment = { method: ApiSalesMethod; cash: number | null; card: number | null; /** What the screen says: compared by the server, never used. */ expected: number }
export type ApiSubscriptionSaved = {
  id: number
  status: ApiSubscriberStatus
  next_on: string
  resume_on: string | null
  end_on: string | null
  last_refill_at: string | null
  /** The paid fee; null when nothing was paid. */
  sale: { no: string; invoice_no: string; paid: number } | null
}
export type ApiSubscriberInput = { patient_id: number; plan_id: number; starts_on: string; how: ApiSubscriberHow; address: string | null; items: number[]; payment?: ApiSubscriptionPayment }
export type ApiSubscriptionEndReason = "asked" | "moved" | "doctor" | "failing" | "other"
/** From the next renewal, or today. */
export type ApiSubscriptionWhen = "next" | "today"

const PLANS = "/api/sales/plans"
const BASE = "/api/sales/subscriptions"

export const listSalePlans = (signal?: AbortSignal) => api.get<{ data: ApiSalePlan[] }>(PLANS, { signal })
export const createSalePlan = (body: ApiSalePlanInput & { request_key: string }) => api.post<unknown>(PLANS, body)
export const updateSalePlan = (id: number, body: ApiSalePlanInput & { open: boolean }) => api.put<unknown>(`${PLANS}/${id}`, body)
export const endSalePlan = (id: number, body: { how: "move"; move_to_plan_id: number } | { how: "renewal" }) => api.post<{ data: { active: number } }>(`${PLANS}/${id}/end`, body)
export const deleteSalePlan = (id: number) => api.delete<unknown>(`${PLANS}/${id}`)

export const listSubscribers = (query: { q?: string; filter?: ApiSubscriberFilter; page?: number }, signal?: AbortSignal) => api.get<ApiSubscribers>(BASE, { query, signal })
export const findSubscriberPatients = (q: string, signal?: AbortSignal) => api.get<{ data: ApiSubscriberPatient[] }>(`${BASE}/patients`, { query: { q }, signal })
export const openSubscriberPatient = (id: number, signal?: AbortSignal) => api.get<{ data: ApiSubscriberFile }>(`${BASE}/patients`, { query: { patient_id: id }, signal })
export const addSubscription = (body: ApiSubscriberInput & { request_key: string }) => api.post<{ data: ApiSubscriptionSaved }>(BASE, body)
export const changeSubscriptionPlan = (id: number, body: { request_key: string; plan_id: number; when: ApiSubscriptionWhen; payment?: ApiSubscriptionPayment }) => api.post<{ data: ApiSubscriptionSaved }>(`${BASE}/${id}/plan`, body)
export const pauseSubscription = (id: number, months: 1 | 2 | null) => api.post<{ data: ApiSubscriptionSaved }>(`${BASE}/${id}/pause`, { months })
export const endSaleSubscription = (id: number, body: { when: ApiSubscriptionWhen; reason: ApiSubscriptionEndReason }) => api.post<{ data: ApiSubscriptionSaved }>(`${BASE}/${id}/end`, body)
