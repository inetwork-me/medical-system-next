"use client"

import { useAuthMode } from "@/components/shell/session"
import { DepositsTab } from "./deposits"
import { DepositsTabLive } from "./deposits-live"

/** Treasury · Deposits: the branch's real deposits on the API session, the design's sample deposits in the sample build. */
export function DepositsRoute() {
  return useAuthMode() === "api" ? <DepositsTabLive /> : <DepositsTab />
}
