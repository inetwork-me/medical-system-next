"use client"

import { useAuthMode } from "@/components/shell/session"
import { InsurersTabLive } from "./insurers-live"
import { InsurersTab } from "./tabs"

/** Billing · Insurers: the group's real agreements on the API session, the design's sample cards in the sample build. */
export function InsurersRoute() {
  return useAuthMode() === "api" ? <InsurersTabLive /> : <InsurersTab />
}
