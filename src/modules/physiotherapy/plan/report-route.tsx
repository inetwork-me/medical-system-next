"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanReport } from "./report"
import { PlanReportLive } from "./report-live"

/** Plan of care · Progress report: the real report on the API session, the design's sample in the sample build. */
export function PlanReportRoute() {
  return useAuthMode() === "api" ? <PlanReportLive /> : <PlanReport />
}
