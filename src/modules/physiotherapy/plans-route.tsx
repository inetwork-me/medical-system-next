"use client"

import { useAuthMode } from "@/components/shell/session"
import { Plans } from "./plans"
import { PlansLive } from "./plans-live"

/** Physiotherapy · Plans of care: the branch's real plans on the API session, the design's sample plans in the sample build. */
export function PlansRoute() {
  return useAuthMode() === "api" ? <PlansLive /> : <Plans />
}
