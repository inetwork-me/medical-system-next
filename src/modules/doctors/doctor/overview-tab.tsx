"use client"

import { useAuthMode } from "@/components/shell/session"
import { DoctorOverview as SampleOverview } from "./overview"
import { LiveOverview } from "./overview-live"

/** Doctor page · Overview. On the real session the tab reads the API; the sample build keeps the Doctors store. */
export function DoctorOverviewTab() {
  return useAuthMode() === "api" ? <LiveOverview /> : <SampleOverview />
}
