"use client"

import { useAuthMode } from "@/components/shell/session"
import { OffersTab } from "./offers"
import { SalesOffersLive } from "./offers-live"

/** Sales · Offers and loyalty: the offers and the points rules of the hospital group on the API, the design's sample offers in the sample build. */
export function SalesOffersRoute() {
  return useAuthMode() === "api" ? <SalesOffersLive /> : <OffersTab />
}
