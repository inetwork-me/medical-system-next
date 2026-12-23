"use client"

import { useAuthMode } from "@/components/shell/session"
import { ClaimsTabLive } from "./claims-live"
import { ClaimsTab } from "./tabs"

/** Billing · Claims: the branch's real claims on the API session, the design's sample claims in the sample build. */
export function ClaimsRoute() {
  return useAuthMode() === "api" ? <ClaimsTabLive /> : <ClaimsTab />
}
