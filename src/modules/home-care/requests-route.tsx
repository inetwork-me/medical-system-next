"use client"

import { useAuthMode } from "@/components/shell/session"
import { HomeCareRequests } from "./requests"
import { RequestsLive } from "./requests-live"

/** Home care · Requests: the branch's real requests on the API session, the design's sample requests in the sample build. */
export function RequestsRoute() {
  return useAuthMode() === "api" ? <RequestsLive /> : <HomeCareRequests />
}
