"use client"

import { useAuthMode } from "@/components/shell/session"
import { Worklist } from "./worklist"
import { WorklistLive } from "./worklist-live"

/** Lab · Worklist: the real page on the API session, the design's sample page in the sample build. */
export function WorklistPage() {
  return useAuthMode() === "api" ? <WorklistLive /> : <Worklist />
}
