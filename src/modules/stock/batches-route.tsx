"use client"

import { useAuthMode } from "@/components/shell/session"
import { BatchesTabLive } from "./batches-live"
import { BatchesTab } from "./operations"

/** Stock · Batches and expiry: the group's real batches on the API session, the design's sample batches in the sample build. */
export function BatchesRoute() {
  return useAuthMode() === "api" ? <BatchesTabLive /> : <BatchesTab />
}
