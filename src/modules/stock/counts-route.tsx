"use client"

import { useAuthMode } from "@/components/shell/session"
import { CountsTabLive } from "./counts-live"
import { CountsTab } from "./operations"

/** Stock · Counts: the open count of the branch on the API session, the design's sample count in the sample build. */
export function CountsRoute() {
  return useAuthMode() === "api" ? <CountsTabLive /> : <CountsTab />
}
