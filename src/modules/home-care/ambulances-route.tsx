"use client"

import { useAuthMode } from "@/components/shell/session"
import { HomeCareAmbulances } from "./ambulances"
import { AmbulancesLive } from "./ambulances-live"

/** Home care · Ambulances: the branch's real ambulances on the API session, the design's sample ambulances in the sample build. */
export function AmbulancesRoute() {
  return useAuthMode() === "api" ? <AmbulancesLive /> : <HomeCareAmbulances />
}
