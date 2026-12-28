"use client"

import { useAuthMode } from "@/components/shell/session"
import { CounterTab } from "./counter"
import { SalesCounterLive } from "./counter-live"

/** Sales · Counter: sells for the branch of the session on the API, the design's sample products in the sample build. */
export function SalesCounterRoute() {
  return useAuthMode() === "api" ? <SalesCounterLive /> : <CounterTab />
}
