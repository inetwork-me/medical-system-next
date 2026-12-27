"use client"

import { useAuthMode } from "@/components/shell/session"
import { Today } from "./today"
import { TodayLive } from "./today-live"

/** Physiotherapy · Today: the branch's real sessions on the API session, the design's sample day in the sample build. */
export function TodayRoute() {
  return useAuthMode() === "api" ? <TodayLive /> : <Today />
}
