"use client"

import { useAuthMode } from "@/components/shell/session"
import { ReconciliationTab } from "./reconciliation"
import { ReconciliationTabLive } from "./reconciliation-live"

/** Treasury · Reconciliation: the branch's real machines and transfers on the API session, the design's sample ones in the sample build. */
export function ReconciliationRoute() {
  return useAuthMode() === "api" ? <ReconciliationTabLive /> : <ReconciliationTab />
}
