"use client"

import { useAuthMode } from "@/components/shell/session"
import { ReportsPage } from "./reports"
import { ReportsLive } from "./reports-live"

/** Imaging · Reports: the real figures on a clinic session, the sample month in the sample build. */
export function ReportsRoute() {
  return useAuthMode() === "api" ? <ReportsLive /> : <ReportsPage />
}
