"use client"

import { useAuthMode } from "@/components/shell/session"
import { OverviewTab } from "./overview"
import { OverviewTabLive } from "./overview-live"

/** Treasury · Overview: the branch's real figures on the API session, the design's sample ones in the sample build. */
export function OverviewRoute() {
  return useAuthMode() === "api" ? <OverviewTabLive /> : <OverviewTab />
}
