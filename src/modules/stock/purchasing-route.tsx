"use client"

import { useAuthMode } from "@/components/shell/session"
import { PoPage, PurchasingTab } from "./operations"
import { OrderPageLive } from "./order-live"
import { PurchasingTabLive } from "./purchasing-live"

/** Stock · Purchasing: the group's real orders on the API session, the design's sample orders in the sample build. */
export function PurchasingRoute() {
  return useAuthMode() === "api" ? <PurchasingTabLive /> : <PurchasingTab />
}

/** The page of one order: the real one on the API session, the design's sample in the sample build. */
export function PoPageRoute() {
  return useAuthMode() === "api" ? <OrderPageLive /> : <PoPage />
}
