"use client"

import { useAuthMode } from "@/components/shell/session"
import { TransfersTab } from "./operations"
import { TransfersTabLive } from "./transfers-live"

/** Stock · Transfers: the group's real transfers on the API session, the design's sample transfers in the sample build. */
export function TransfersRoute() {
  return useAuthMode() === "api" ? <TransfersTabLive /> : <TransfersTab />
}
