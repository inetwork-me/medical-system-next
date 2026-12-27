"use client"

import { useAuthMode } from "@/components/shell/session"
import { SuppliersTab } from "./operations"
import { SuppliersTabLive } from "./suppliers-live"

/** Stock · Suppliers: the group's real suppliers on the API session, the design's sample suppliers in the sample build. */
export function SuppliersRoute() {
  return useAuthMode() === "api" ? <SuppliersTabLive /> : <SuppliersTab />
}
