import { api } from "./client.ts"
import type { ApiCollectorId, ApiSaleMethod, ApiSaleProblemCode, ApiSaleWarning } from "./pharmacy-counter.ts"
import type { ApiSalesRxName, ApiSalesRxStep } from "./sales-prescriptions.ts"

/** Sales > Pharmacy > Dispense (SAL-05): shapes and calls of /api/sales/prescriptions/{no} (docs/api/sales-prescriptions.md in the API repo). */
export type ApiRxDispenseName = ApiSalesRxName & { short_en: string; short_ar: string }

/** What the pharmacist chose for an item; what is not named follows the server's rules. */
export type ApiRxDispenseChoice = { item_id: number; product_id?: number; agreed?: boolean; give?: "now" | "later" }

export type ApiRxDispenseItem = ApiRxDispenseName & {
  id: number
  dose: string
  frequency: string
  days: number
  instructions: string | null
  /** Packs still to be given; `qty` of them are in stock here. */
  left: number
  given: number
  qty: number
  now: boolean
  why: "needs_approval" | "out_of_stock" | "held_back" | null
  needs_approval: boolean
  /** What the insurer pays of it, in percent. */
  pct: number | null
  product_id: number | null
  price: number | null
  controlled: boolean
  batches: { batch_no: string; expires_on: string; qty: number }[]
  problem: ApiSaleProblemCode | null
  /** The cheapest product it can be swapped with. */
  swap: (ApiRxDispenseName & { product_id: number; price: number }) | null
  swapped_from: (ApiRxDispenseName & { price: number }) | null
}

export type ApiRxDispense = {
  no: string
  /** Given in full. */
  done: boolean
  step: ApiSalesRxStep
  next: Exclude<ApiSalesRxStep, "new" | "handed_over"> | null
  sent_at: string | null
  patient: ApiSalesRxName & {
    mrn: string
    age: number | null
    sex: "male" | "female" | null
    /** Masked. */
    mobile: string | null
    insurance: (ApiRxDispenseName & { class: string }) | null
    allergies: string[]
    no_known_allergies: boolean
  }
  items: ApiRxDispenseItem[]
  /** Null when nothing would be given now: nothing was checked. */
  check: { warnings: ApiSaleWarning[]; allergies_recorded: boolean } | null
  totals: { total: number; insurer_share: number; patient_pays: number; pct: number | null }
  controlled: boolean
  version: string | null
}

export type ApiRxLabels = {
  language: "en" | "ar"
  date: string
  branch: string
  texts: { batch: string; expiry: string; qty: string; date: string }
  labels: { patient: string; medicine: string; qty: number; dose: string; frequency: string; days: string; instructions: string | null; batch_no: string; expires_on: string }[]
}

export type ApiRxDispenseInput = {
  request_key: string
  items: ApiRxDispenseChoice[]
  version: string
  counselled: true
  /** What the screen says the patient pays: compared by the server, never used. */
  expected: number
  method: ApiSaleMethod | null
  cash: number | null
  card: number | null
  override_keys: string[]
  override_reason: string | null
  collector: { id_type: ApiCollectorId; last4: string } | null
}

export type ApiRxDispensed = { id: number; no: string; invoice_no: string; patient_pays: number; left_items: number }

const at = (no: string) => `/api/sales/prescriptions/${encodeURIComponent(no)}`

const asQuery = (items: ApiRxDispenseChoice[]) => {
  const q: Record<string, string | number> = {}
  items.forEach((it, n) => {
    q[`items[${n}][item_id]`] = it.item_id
    if (it.product_id !== undefined) q[`items[${n}][product_id]`] = it.product_id
    if (it.agreed) q[`items[${n}][agreed]`] = 1
    if (it.give) q[`items[${n}][give]`] = it.give
  })
  return q
}

export const getSalesPrescription = (no: string, items: ApiRxDispenseChoice[], signal?: AbortSignal) => api.get<{ data: ApiRxDispense }>(at(no), { query: asQuery(items), signal })
export const moveSalesPrescription = (no: string, to: NonNullable<ApiRxDispense["next"]>) => api.post<{ data: { step: ApiSalesRxStep } }>(`${at(no)}/step`, { to })
export const getPrescriptionLabels = (no: string, items: ApiRxDispenseChoice[]) => api.get<{ data: ApiRxLabels }>(`${at(no)}/labels`, { query: asQuery(items) })
export const dispenseSalesPrescription = (no: string, body: ApiRxDispenseInput) => api.post<{ data: ApiRxDispensed }>(`${at(no)}/dispense`, body)
