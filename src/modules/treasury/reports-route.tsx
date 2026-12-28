"use client"

import { useAuthMode } from "@/components/shell/session"
import { ReportsTab } from "./reports"
import { ReportsTabLive } from "./reports-live"

/** Treasury · Reports: the hospital's real reports on the API session, the design's sample list in the sample build. */
export function ReportsRoute() {
  return useAuthMode() === "api" ? <ReportsTabLive /> : <ReportsTab />
}
