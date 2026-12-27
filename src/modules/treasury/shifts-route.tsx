"use client"

import { useAuthMode } from "@/components/shell/session"
import { HandoverLive } from "./handover-live"
import { HandoverPage, ShiftsTab } from "./shifts"
import { ShiftsTabLive } from "./shifts-live"

/** Treasury · Shifts: the branch's real shifts on the API session, the design's sample shifts in the sample build. */
export function ShiftsRoute() {
  return useAuthMode() === "api" ? <ShiftsTabLive /> : <ShiftsTab />
}

/** Treasury · Handover: the branch's real shift on the API session, a sample shift in the sample build. */
export function HandoverRoute() {
  return useAuthMode() === "api" ? <HandoverLive /> : <HandoverPage />
}
