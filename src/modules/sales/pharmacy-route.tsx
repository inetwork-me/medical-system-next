"use client"

import { useAuthMode } from "@/components/shell/session"
import { DispenseLive } from "./dispense-live"
import { DispensePage, PharmacyTab } from "./pharmacy"
import { PharmacyQueueLive } from "./pharmacy-live"

/** Sales · Pharmacy: the real queue on the API session, the design's sample one in the sample build. */
export function PharmacyQueueRoute() {
  return useAuthMode() === "api" ? <PharmacyQueueLive /> : <PharmacyTab />
}

/** Sales · Dispense: the real prescription on the API session, the design's sample one in the sample build. */
export function DispenseRoute() {
  return useAuthMode() === "api" ? <DispenseLive /> : <DispensePage />
}
