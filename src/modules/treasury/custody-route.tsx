"use client"

import { useAuthMode } from "@/components/shell/session"
import { CustodyTab } from "./custody"
import { CustodyTabLive } from "./custody-live"

/** Treasury · Custody: the branch's real custody on the API session, the design's sample custody in the sample build. */
export function CustodyRoute() {
  return useAuthMode() === "api" ? <CustodyTabLive /> : <CustodyTab />
}
