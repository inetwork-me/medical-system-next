"use client"

import { useAuthMode } from "@/components/shell/session"
import { ReportsPage } from "./reports"
import { ReportsLive } from "./reports-live"

/** Lab · Reports: the real page on the API session, the design's sample page in the sample build. */
export function LabReportsPage() {
  return useAuthMode() === "api" ? <ReportsLive /> : <ReportsPage />
}
