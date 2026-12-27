"use client"

import { useAuthMode } from "@/components/shell/session"
import { RequestsTab } from "./requests"
import { RequestsTabLive } from "./requests-live"

/** Treasury · Requests: the branch's real requests on the API session, the design's sample requests in the sample build. */
export function RequestsRoute() {
  return useAuthMode() === "api" ? <RequestsTabLive /> : <RequestsTab />
}
