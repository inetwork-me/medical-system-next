"use client"

import { useAuthMode } from "@/components/shell/session"
import { SampleSchedule } from "./schedule"
import { LiveSchedule } from "./schedule-live"

/** Doctor page · Schedule. On the real session the tab reads and writes the API; the sample build keeps the Doctors store. */
export function DoctorSchedule() {
  return useAuthMode() === "api" ? <LiveSchedule /> : <SampleSchedule />
}
