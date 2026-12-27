import { api } from "./client.ts"
import type { ApiSalesMethod } from "./sales-counter.ts"
import type { ApiLoyaltyTier } from "./sales-offers.ts"
import type { ApiSalesOrderStatus } from "./sales-orders.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Subscriptions (SAL-09, SAL-10): shapes and calls of /api/sales/plans and /api/sales/subscriptions (docs/api/sales-subscriptions.md in the API repo). Amounts are in SAR with VAT; days are YYYY-MM-DD. */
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

/* The subscription page (SAL-10). */

/** Why an item can't go now. `not_left`: it was given already in this fill of the prescription. */
export type ApiSubscriptionProblem = "no_refills" | "not_left" | "out_of_stock" | "controlled" | "no_price"
export type ApiSubscriptionItem = ApiStockName & {
  id: number
  /** Null for a product that needs no prescription. */
  prescription_item_id: number | null
  dose: string | null
  /** Of the medicine: tablet, capsule. */
  form: string | null
  frequency: string | null
  qty: number
  /** What goes this time: the rest of a fill that was partly given. */
  sends: number
  /** What the prescription allows at a time; null when it needs none. */
  max: number | null
  /** What the patient pays for it, after the insurer and the plan's discount. */
  amount: number | null
  problem: ApiSubscriptionProblem | null
}
export type ApiSubscriptionRefill = { no: string; at: string; how: ApiSubscriberHow | null; status: ApiSalesOrderStatus; amount: number; insurer: ApiStockName | null }
export type ApiSubscription = {
  id: number
  status: ApiSubscriberStatus
  how: ApiSubscriberHow
  patient: ApiStockName & { id: number; gender: ApiSubscriberGender | null }
  /** The terms in force now. */
  plan: ApiStockName & { id: number; about: string | null; repeats: ApiSalePlanRepeats; discount_pct: number; free_delivery: boolean; reminder: boolean }
  started_on: string
  next_on: string
  resume_on: string | null
  end_on: string | null
  items_count: number
  medicines: boolean
  /** Null, as `prescription`, without the permission to see prescriptions. */
  items: ApiSubscriptionItem[] | null
  prescription: { no: string; refills_left: number; doctor: ApiStockName | null } | null
  /** A whole period with every item and the plan's fee. */
  each: { amount: number; insurer: ApiStockName | null }
  /** The items that can go now; null without items and when it ended. `to_pay` holds the `fee` and the `delivery`. */
  refill: { to_pay: number; fee: number; delivery: number; next_on: string; state: "ready" | "no_refills" | "nothing_to_send" | "plan_ended" } | null
  points: { balance: number; tier: ApiLoyaltyTier; next: ApiLoyaltyTier | null; to_next: number | null; /** 0 to 100. */ progress: number }
  refills: ApiSubscriptionRefill[]
  refills_total: number
  /** Without the cancelled ones. */
  refills_made: number
}
export type ApiSubscriptionMoved = { id: number; status: ApiSubscriberStatus; next_on: string }
export type ApiSubscriptionItemsInput = { items: { id: number; qty: number }[]; add: { prescription_item_id: number; qty: number }[] }
export type ApiSubscriptionRefillInput = { next_on: string; /** The items that can't go, exactly. */ leave_out: number[]; payment?: ApiSubscriptionPayment }
export type ApiSubscriptionRefilled = ApiSubscriptionMoved & { sale: { no: string; invoice_no: string; paid: number }; fee_sale: { no: string; invoice_no: string; paid: number } | null }

export const getSubscription = (id: number, signal?: AbortSignal) => api.get<{ data: ApiSubscription }>(`${BASE}/${id}`, { signal })
export const listSubscriptionRefills = (id: number, page: number, signal?: AbortSignal) => api.get<{ data: ApiSubscriptionRefill[]; meta: { page: number; per_page: number; total: number } }>(`${BASE}/${id}/refills`, { query: { page }, signal })
export const changeSubscriptionItems = (id: number, body: ApiSubscriptionItemsInput) => api.put<{ data: ApiSubscriptionMoved }>(`${BASE}/${id}/items`, body)
export const refillSubscription = (id: number, body: ApiSubscriptionRefillInput & { request_key: string }) => api.post<{ data: ApiSubscriptionRefilled }>(`${BASE}/${id}/refill`, body)
export const skipSubscription = (id: number, nextOn: string) => api.post<{ data: ApiSubscriptionMoved }>(`${BASE}/${id}/skip`, { next_on: nextOn })
export const resumeSubscription = (id: number) => api.post<{ data: ApiSubscriptionMoved }>(`${BASE}/${id}/resume`, {})
