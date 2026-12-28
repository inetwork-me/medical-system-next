"use client"

import { useAuthMode } from "@/components/shell/session"
import { PhysioReports } from "./reports"
import { ReportsLive } from "./reports-live"

/** Physiotherapy · Reports: the real figures on a clinic session, the sample month in the sample build. */
export function ReportsRoute() {
  return useAuthMode() === "api" ? <ReportsLive /> : <PhysioReports />
}
