import { api } from "./client.ts"

/** Billing > Insurers (BIL-06): the insurer agreements of the hospital group (docs/api/billing-insurers.md in the API repo). */

export type ApiInsurerStatus = "active" | "ending" | "unsigned" | "ended"

export type ApiInsurerCard = {
  id: number
  /** The payer key ("bupa"). */
  key: string
  initials: string
  name: { en: string; ar: string }
  agreement_no: string
  status: ApiInsurerStatus
  /** Whole days to the last day, for `active` and `ending`. */
  days_left: number | null
  /** YYYY-MM-DD; null when unsigned. */
  valid_to: string | null
  discount_pct: number
  payment_days: number
  /** Null until claims are on the API: no source yet, not zero. */
  owed: number | null
  approved_pct: number | null
}

export type ApiInsurerList = { data: ApiInsurerCard[]; meta: { agreements: number; owed_total: number | null } }

export const listBillingInsurers = (signal?: AbortSignal) => api.get<ApiInsurerList>("/api/billing/insurers", { signal })
