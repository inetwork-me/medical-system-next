"use client"

import { useAuthMode } from "@/components/shell/session"
import { Therapists } from "./therapists"
import { TherapistsLive } from "./therapists-live"

/** Physiotherapy · Therapists: the branch's real waiting room and therapists on the API session, the design's sample day in the sample build. */
export function TherapistsRoute() {
  return useAuthMode() === "api" ? <TherapistsLive /> : <Therapists />
}
