"use client"

import { useAuthMode } from "@/components/shell/session"
import { PharmacyBatches } from "./batches"
import { PharmacyBatchesLive } from "./batches-live"

/** Pharmacy · Batches & expiry: the group's real batches on the API session, the design's sample batches in the sample build. */
export function PharmacyBatchesRoute() {
  return useAuthMode() === "api" ? <PharmacyBatchesLive /> : <PharmacyBatches />
}
