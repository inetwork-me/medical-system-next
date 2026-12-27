"use client"

import { useAuthMode } from "@/components/shell/session"
import { HomeCareHistory } from "./history"
import { HistoryLive } from "./history-live"

/** Home care · Visit history: the branch's real visits on the API session, the design's sample visits in the sample build. */
export function HistoryRoute() {
  return useAuthMode() === "api" ? <HistoryLive /> : <HomeCareHistory />
}
