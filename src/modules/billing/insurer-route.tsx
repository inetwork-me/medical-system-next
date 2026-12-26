"use client"

import { useAuthMode } from "@/components/shell/session"
import { InsurerPageLive } from "./insurer-live"
import { InsurerPage } from "./insurer-page"

/** Billing · Insurer: the group's real agreement on the API session, the design's sample insurer in the sample build. */
export function InsurerRoute() {
  return useAuthMode() === "api" ? <InsurerPageLive /> : <InsurerPage />
}
