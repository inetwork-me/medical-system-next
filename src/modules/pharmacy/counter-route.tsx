"use client"

import { useAuthMode } from "@/components/shell/session"
import { PharmacyCounter } from "./counter"
import { PharmacyCounterLive } from "./counter-live"

/** Pharmacy · Counter: sells the real batches on the API session, the design's sample ones in the sample build. */
export function PharmacyCounterRoute() {
  return useAuthMode() === "api" ? <PharmacyCounterLive /> : <PharmacyCounter />
}
