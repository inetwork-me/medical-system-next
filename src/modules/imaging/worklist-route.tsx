"use client"

import { useAuthMode } from "@/components/shell/session"
import { Worklist } from "./worklist"
import { WorklistLive } from "./worklist-live"

/** Imaging · Worklist: the branch's real orders on the API session, the design's sample day in the sample build. */
export function WorklistRoute() {
  return useAuthMode() === "api" ? <WorklistLive /> : <Worklist />
}
