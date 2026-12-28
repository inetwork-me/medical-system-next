"use client"

import { useAuthMode } from "@/components/shell/session"
import { OverviewTab } from "./overview"
import { SalesOverviewLive } from "./overview-live"

/** Sales · Overview: the figures of the API, the design's sample figures in the sample build. */
export function SalesOverviewRoute() {
  return useAuthMode() === "api" ? <SalesOverviewLive /> : <OverviewTab />
}
