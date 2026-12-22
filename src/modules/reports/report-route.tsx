"use client"

import { useAuthMode } from "@/components/shell/session"
import { LiveReportPage } from "./report-live"
import { ReportPage } from "./report-page"

/** Report (`/reports/library/report?id=`): the saved report from the API on the real session (REP-07), the design's sample otherwise. */
export function ReportRoute() {
  return useAuthMode() === "api" ? <LiveReportPage /> : <ReportPage />
}
