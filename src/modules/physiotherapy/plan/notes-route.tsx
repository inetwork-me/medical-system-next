"use client"

import { useAuthMode } from "@/components/shell/session"
import { PlanNotes } from "./note"
import { PlanNotesLive } from "./notes-live"

/** Plan of care · Session notes: the real notes on the API session, the design's sample in the sample build. */
export function PlanNotesRoute() {
  return useAuthMode() === "api" ? <PlanNotesLive /> : <PlanNotes />
}
