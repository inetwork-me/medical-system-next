import { api } from "./client.ts"
import type { ApiSalesCategory } from "./sales-counter.ts"
import type { ApiStockName } from "./stock-products.ts"

/** Sales > Offers and loyalty (SAL-08): shapes and calls of docs/api/sales-offers.md in the API repo. Offers and points serve the whole hospital group. */
export type ApiSaleOfferType = "secondHalf" | "percent" | "coupon"
export type ApiSaleOfferChannels = "both" | "counter" | "online"
export type ApiSaleOfferCategory = Exclude<ApiSalesCategory, "medicines">

export type ApiSaleOffer = ApiStockName & {
  id: number
  type: ApiSaleOfferType
  percent: number | null
  code: string | null
  category: ApiSaleOfferCategory
  channels: ApiSaleOfferChannels
  starts_on: string
  /** Null: no end date. */
  ends_on: string | null
  state: "running" | "scheduled" | "ended"
  /** The paid sales it lowered; null while it is scheduled. */
  used: number | null
}
export type ApiSaleOffers = { data: ApiSaleOffer[]; meta: { page: number; per_page: number; total: number; last_page: number } }
export type ApiSaleOfferInput = {
  name: string
  type: ApiSaleOfferType
  percent?: number
  code?: string
  category: ApiSaleOfferCategory
  channels: ApiSaleOfferChannels
  starts_on: string
  ends_on?: string
}

export type ApiLoyaltyTier = "silver" | "gold" | "platinum"
/** `earn`: points per SAR paid. `burn`: points worth SAR 1. */
export type ApiLoyaltyRules = { earn: number; burn: number }
export type ApiLoyalty = {
  rules: ApiLoyaltyRules
  members: number
  used_this_month: number
  /** The points customers hold now. */
  open_points: number
  /** `share` is whole percent. */
  tiers: { id: ApiLoyaltyTier; from: number; share: number }[]
}

export const listSaleOffers = (page: number, signal?: AbortSignal) => api.get<ApiSaleOffers>("/api/sales/offers", { query: { page }, signal })
export const createSaleOffer = (body: ApiSaleOfferInput & { request_key: string }) => api.post<{ data: ApiSaleOffer }>("/api/sales/offers", body)
export const getLoyalty = (signal?: AbortSignal) => api.get<{ data: ApiLoyalty }>("/api/sales/loyalty", { signal })
export const saveLoyaltyRules = (body: ApiLoyaltyRules & { request_key: string }) => api.put<{ data: ApiLoyalty }>("/api/sales/loyalty", body)
